/* Komara City — service worker v12 (relais de sw-v12.js)
   Objectif : le jeu s'ouvre même sans réseau, même après une toute première visite.
   La version précédente précachait « sim.js » alors que la page demande
   « sim.js?v=12 » : hors ligne, ce fichier manquait et l'écran restait vide. */
const VERSION = "v17";
const CACHE = "komara-city-" + VERSION;

const SHELL = [
  "./",
  "index.html",
  "style.css",
  "sim.js",
  "sim.js?v=17",
  "sw-v12.js",
  "manifest.json",
  "icon-192.png",
  "icon-512.png",
  "icon-maskable-192.png",
  "icon-maskable-512.png",
  "assets/logo-256.png",
  "assets/apple-touch-icon.png",
  "assets/favicon-64.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) =>
      // Un fichier absent ne doit pas faire échouer toute l'installation.
      Promise.allSettled(SHELL.map((u) => c.add(new Request(u, { cache: "reload" }))))
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      // on supprime TOUT ce qui n'est pas la version courante, y compris les vieux caches casses
      .then((noms) => Promise.all(noms.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
      .then(() => self.clients.matchAll({ type: "window" }))
      .then((pages) => pages.forEach((c) => c.postMessage({ type: "maj", version: VERSION })))
  );
});

self.addEventListener("message", (e) => {
  if (e.data && e.data.type === "skip") self.skipWaiting();
});

function depuisCache(requete) {
  // Correspondance EXACTE d'abord : si la page demande sim.js?v=17 et que le cache
  // ne contient que sim.js?v=12, on va chercher la nouvelle version sur le reseau.
  // ignoreSearch ne sert plus que de secours hors ligne.
  return caches.match(requete).then((r) => r || caches.match(requete, { ignoreSearch: true }));
}

self.addEventListener("fetch", (e) => {
  const requete = e.request;
  if (requete.method !== "GET") return;

  const url = new URL(requete.url);
  if (url.origin !== self.location.origin) return; // on ne touche pas au reste
  // Les fichiers de service worker ne passent JAMAIS par le cache : sinon ils ne se mettent plus a jour.
  if (/\/sw(-v\d+)?\.js$/.test(url.pathname)) return;

  // Navigation : réseau d'abord, sinon la page déjà connue.
  if (requete.mode === "navigate") {
    e.respondWith(
      fetch(requete)
        .then((rep) => {
          const copie = rep.clone();
          caches.open(CACHE).then((c) => c.put(requete, copie)).catch(() => {});
          return rep;
        })
        .catch(() =>
          caches.match("./", { ignoreSearch: true })
            .then((r) => r || caches.match("index.html", { ignoreSearch: true }))
            .then((r) => r || new Response(
              "<!doctype html><meta charset=utf-8><title>Komara City</title>" +
              "<body style='font:16px system-ui;background:#0a0f0c;color:#e8dcc0;" +
              "display:grid;place-items:center;height:100vh;margin:0;text-align:center'>" +
              "<div><h1>Komara City</h1><p>Ouvre le jeu une première fois avec internet, " +
              "il s'installera pour de bon.</p></div>",
              { headers: { "Content-Type": "text/html; charset=utf-8" } }
            ))
        )
    );
    return;
  }

  // Fichiers du jeu : cache d'abord (instantané), réseau en secours et mise à jour
  // silencieuse en arrière-plan.
  e.respondWith(
    depuisCache(requete).then((enCache) => {
      const reseau = fetch(requete)
        .then((rep) => {
          if (rep && rep.status === 200) {
            const copie = rep.clone();
            caches.open(CACHE).then((c) => c.put(requete, copie)).catch(() => {});
          }
          return rep;
        })
        .catch(() => null);
      return enCache || reseau.then((r) => r || Response.error());
    })
  );
});
