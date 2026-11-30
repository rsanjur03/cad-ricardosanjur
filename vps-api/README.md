# Backend Nube CAD Pro — Despliegue en VPS Contabo (`api.ricardosanjur.com`)

Backend ligero sin dependencias externas (Node.js 22) para sincronizar cuentas y proyectos `.cadpro.json` desde **`cad.ricardosanjur.com`**.

## Despliegue rápido en Ubuntu (VPS Contabo)

1. Crea un registro DNS `A` en Cloudflare apuntando **`api.ricardosanjur.com`** a la IP de tu VPS Contabo.
2. En tu VPS Contabo:

```bash
git clone https://github.com/rsanjur03/cad-ricardosanjur.git
cd cad-ricardosanjur/vps-api
echo "JWT_SECRET=$(openssl rand -hex 32)" > .env
docker compose up -d --build
```

3. Configura HTTPS automático con **Caddy** (o Nginx + Certbot):

```caddy
api.ricardosanjur.com {
    reverse_proxy 127.0.0.1:8787
}
```

4. Abre **`https://cad.ricardosanjur.com`** → pulsa **`☁️ Proy`** → pestaña **Nube VPS Contabo** → crea tu cuenta y guarda/sincroniza proyectos entre campo y oficina.
