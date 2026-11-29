/* MoveLink dsp: a TCP byte pipe between ui.js (the Force-protocol surface, module/surface.mjs) and the Live III.
 *
 * All plugin entry points run on the SPI audio thread, so they only touch lock-free SPSC rings and
 * never block, allocate or log. A SCHED_OTHER worker thread (cores 0-2, off the SPI core) owns the socket.
 *
 * Wire: raw bytes both ways, no framing here (ui.js splits messages like flsurf does; sysex can be long).
 * ui.js -> dsp: set_param("tx", "<hex bytes>");  dsp -> ui.js: get_param("rx") returns hex bytes.
 */
#define _GNU_SOURCE
#include <arpa/inet.h>
#include <errno.h>
#include <netinet/in.h>
#include <netinet/tcp.h>
#include <poll.h>
#include <pthread.h>
#include <sched.h>
#include <signal.h>
#include <stdatomic.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <time.h>
#include <string.h>
#include <sys/socket.h>
#include <unistd.h>

#include "plugin_api_v1.h"

#define PORT 6770 /* the port flsurf serves: forcespoof's "Force Link" thread dials the host in b.conf on it */
#define RING 16384 /* bytes, power of two */

typedef struct {
    uint8_t b[RING];
    _Atomic uint32_t head, tail; /* producer writes head, consumer writes tail */
} ring_t;

static int ring_push(ring_t *r, uint8_t c) {
    uint32_t h = atomic_load_explicit(&r->head, memory_order_relaxed);
    if (h - atomic_load_explicit(&r->tail, memory_order_acquire) >= RING) return 0;
    r->b[h & (RING - 1)] = c;
    atomic_store_explicit(&r->head, h + 1, memory_order_release);
    return 1;
}

static int ring_pop(ring_t *r, uint8_t *c) {
    uint32_t t = atomic_load_explicit(&r->tail, memory_order_relaxed);
    if (t == atomic_load_explicit(&r->head, memory_order_acquire)) return 0;
    *c = r->b[t & (RING - 1)];
    atomic_store_explicit(&r->tail, t + 1, memory_order_release);
    return 1;
}

/* worker-thread only: with /data/UserData/schwung/movelink.debug present, every byte batch each way goes to /tmp/movelink.log */
static void dbg(const char *dir, const uint8_t *b, ssize_t n) {
    static int on = -1;
    if (on < 0) on = access("/data/UserData/schwung/movelink.debug", F_OK) == 0;
    if (!on) return;
    FILE *f = fopen("/tmp/movelink.log", "a");
    if (!f) return;
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    fprintf(f, "%ld.%03ld %s %zd:", (long)t.tv_sec, t.tv_nsec / 1000000, dir, n);
    for (ssize_t i = 0; i < n && i < 2048; i++) fprintf(f, " %02x", b[i]);
    fputs(n > 2048 ? " ...\n" : "\n", f);
    fclose(f);
}

typedef struct {
    ring_t to_peer;   /* ui.js -> worker (Force-protocol bytes for the script) */
    ring_t from_peer; /* worker -> ui.js (the script's sysex, LED CCs, text commands) */
    _Atomic int peers, quit;
    pthread_t thread;
    int started;
} inst_t;

static int hexval(char c) {
    if (c >= '0' && c <= '9') return c - '0';
    if (c >= 'a' && c <= 'f') return c - 'a' + 10;
    if (c >= 'A' && c <= 'F') return c - 'A' + 10;
    return -1;
}

static void *worker(void *arg) {
    inst_t *in = arg;
    struct sched_param sp = {.sched_priority = 0};
    sched_setscheduler(0, SCHED_OTHER, &sp);
    cpu_set_t set;
    CPU_ZERO(&set);
    CPU_SET(0, &set);
    CPU_SET(1, &set);
    CPU_SET(2, &set);
    sched_setaffinity(0, sizeof(set), &set);
    signal(SIGPIPE, SIG_IGN);

    int ls = socket(AF_INET, SOCK_STREAM, 0);
    int one = 1;
    setsockopt(ls, SOL_SOCKET, SO_REUSEADDR, &one, sizeof(one));
    struct sockaddr_in a = {.sin_family = AF_INET, .sin_port = htons(PORT), .sin_addr.s_addr = htonl(INADDR_ANY)};
    if (bind(ls, (struct sockaddr *)&a, sizeof(a)) || listen(ls, 1)) {
        close(ls);
        return NULL;
    }

    int cs = -1;
    while (!atomic_load(&in->quit)) {
        struct pollfd p[2] = {{ls, POLLIN, 0}, {cs, POLLIN, 0}};
        poll(p, cs >= 0 ? 2 : 1, 5); /* 5 ms also paces the tx ring drain */
        if (p[0].revents & POLLIN) {
            int n = accept(ls, NULL, NULL);
            if (n >= 0) {
                if (cs >= 0) close(cs); /* newest peer wins */
                cs = n;
                setsockopt(cs, IPPROTO_TCP, TCP_NODELAY, &one, sizeof(one));
                atomic_store(&in->peers, 1);
            }
        }
        if (cs >= 0 && (p[1].revents & (POLLIN | POLLHUP | POLLERR))) {
            uint8_t buf[1024];
            ssize_t r = recv(cs, buf, sizeof(buf), 0);
            if (r <= 0) {
                close(cs);
                cs = -1;
                atomic_store(&in->peers, 0);
            } else {
                dbg("from-live3", buf, r);
                for (ssize_t i = 0; i < r; i++) ring_push(&in->from_peer, buf[i]);
            }
        }
        uint8_t out[256], c;
        int n = 0;
        while (n < (int)sizeof(out) && ring_pop(&in->to_peer, &c)) out[n++] = c;
        if (n && cs >= 0) dbg("to-live3", out, n);
        if (n && cs >= 0 && send(cs, out, n, MSG_NOSIGNAL) < 0) {
            close(cs);
            cs = -1;
            atomic_store(&in->peers, 0);
        }
    }
    if (cs >= 0) close(cs);
    close(ls);
    return NULL;
}

static void *create_instance(const char *dir, const char *defaults) {
    (void)dir; (void)defaults;
    inst_t *in = calloc(1, sizeof(*in));
    if (!in) return NULL;
    if (pthread_create(&in->thread, NULL, worker, in) == 0) in->started = 1;
    return in;
}

static void destroy_instance(void *p) {
    inst_t *in = p;
    atomic_store(&in->quit, 1);
    if (in->started) pthread_join(in->thread, NULL);
    free(in);
}

static void on_midi(void *p, const uint8_t *msg, int len, int source) { (void)p; (void)msg; (void)len; (void)source; }

static void set_param(void *p, const char *key, const char *val) {
    inst_t *in = p;
    if (strcmp(key, "tx")) return;
    for (const char *c = val; c[0] && c[1]; c += 2) {
        int h = hexval(c[0]), l = hexval(c[1]);
        if (h < 0 || l < 0) return;
        ring_push(&in->to_peer, (uint8_t)(h << 4 | l));
    }
}

static int get_param(void *p, const char *key, char *buf, int len) {
    inst_t *in = p;
    if (!strcmp(key, "peers")) return snprintf(buf, len, "%d", atomic_load(&in->peers));
    if (!strcmp(key, "rx")) { /* hex bytes of whatever the peer sent since the last call, up to what fits */
        int n = 0;
        uint8_t c;
        while (n + 3 <= len && n < 1024 && ring_pop(&in->from_peer, &c)) n += snprintf(buf + n, len - n, "%02x", c);
        if (n < len) buf[n] = 0;
        return n;
    }
    return -1;
}

static int get_error(void *p, char *buf, int len) { (void)p; (void)buf; (void)len; return 0; }
static void render_block(void *p, int16_t *out, int frames) { (void)p; (void)out; (void)frames; }

static plugin_api_v2_t api = {MOVE_PLUGIN_API_VERSION_2, create_instance, destroy_instance, on_midi, set_param, get_param, get_error, render_block};

plugin_api_v2_t *move_plugin_init_v2(const host_api_v1_t *host) { (void)host; return &api; }
