# HTTPS

Les navigateurs n’autorisent l’installation et le mode hors ligne que sur une adresse en `https://`, ou sur `localhost`. En simple `http://`, l’application fonctionne, mais sans ces deux possibilités.

L’image ne gère pas HTTPS. Placez devant elle un serveur mandataire (reverse proxy) qui s’en charge.

L’application doit être à la racine d’un domaine ou d’un sous-domaine, comme `https://rando.example.org/`. Elle ne fonctionne pas dans un sous-dossier, comme `https://example.org/rando/`.

## Avec Caddy

Caddy obtient et renouvelle le certificat tout seul. Le domaine doit pointer vers le serveur, et les ports 80 et 443 doivent être ouverts. Dans le fichier `Caddyfile` :

```text
rando.example.org {
    reverse_proxy 127.0.0.1:8080
}
```

## Avec nginx

Si vous avez déjà un certificat, par exemple obtenu avec Certbot :

```nginx
server {
    listen 443 ssl;
    server_name rando.example.org;
    ssl_certificate     /etc/letsencrypt/live/rando.example.org/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/rando.example.org/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_set_header Host $host;
    }
}

server {
    listen 80;
    server_name rando.example.org;
    return 301 https://$host$request_uri;
}
```

Dans les deux cas, lancez l’application avec `PORT=127.0.0.1:8080` pour qu’elle ne soit pas joignable sans passer par HTTPS.

## En-têtes à conserver

L’image envoie déjà ses en-têtes de sécurité. Votre serveur mandataire ne doit pas les remplacer :

- `Content-Security-Policy` limite les adresses que la page peut contacter aux services de carte utilisés ;
- `Referrer-Policy` laisse passer l’adresse du site, que les serveurs d’OpenStreetMap exigent ;
- `Cache-Control` évite qu’une ancienne version reste en mémoire.
