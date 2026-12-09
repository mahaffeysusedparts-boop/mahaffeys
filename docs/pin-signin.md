# PIN sign-in

PIN sign-in is an extra way to log in from the yard's own network. Username and password work from anywhere. A PIN never works from cell data or any other off-site connection, even if someone copies the request.

An administrator sets a 4 to 6 digit PIN in **Settings → User access** with **Set PIN**. The PIN is stored as a hash. It is not shown again.

## How the server decides "on the yard network"

The office server is `192.168.1.210`. Nginx on that machine accepts the browser connection and forwards it to the app at `127.0.0.1:3000`. The app itself therefore always sees localhost unless it reads the client address nginx recorded.

Nginx in `nginx.conf.example` sets:

```nginx
proxy_set_header X-Real-IP $remote_addr;
```

`$remote_addr` is the address nginx actually accepted. A visitor cannot replace it. The app trusts `X-Real-IP` only when the connection to the app comes from a trusted proxy (by default `127.0.0.1` and `::1`). It ignores `X-Forwarded-For`, because a caller can put `192.168.1.50` at the front of that header and nginx keeps it.

If the proxy is local but `X-Real-IP` is missing, PIN sign-in is turned off. That is deliberate. Treating "the request came from localhost" as "the person is on the yard Wi-Fi" would allow PIN for everyone on the public site, since public traffic also arrives through nginx.

Allowed networks default to `192.168.1.0/24`, plus localhost for a browser on the server itself.

## Environment variables

Set these in the server environment (the `.env` next to the app, or the PM2 environment) before restart. Both are optional.

```bash
PIN_ALLOWED_CIDRS=192.168.1.0/24,127.0.0.1/32,::1/128
PIN_TRUSTED_PROXIES=127.0.0.1/32,::1/128
```

- `PIN_ALLOWED_CIDRS` — who may use a PIN. Default is the yard LAN plus localhost.
- `PIN_TRUSTED_PROXIES` — who is allowed to tell the app the real client address via `X-Real-IP`. Default is nginx on this same machine.

Docker Compose is different: the app sees the nginx container's address, not `127.0.0.1`. Set `PIN_TRUSTED_PROXIES` to that container's IP (or its Docker subnet) or PIN sign-in stays hidden. Do not publish port 3000 to the internet. Only nginx should be able to connect to the app and set `X-Real-IP`.

There is no Cloudflare tunnel in this repo. If one is added later, nginx must still set `X-Real-IP` from the real client (for example Cloudflare's connecting IP) and that proxy address must be listed in `PIN_TRUSTED_PROXIES`. Do not treat the tunnel as the yard LAN.

## After you pull

No new database command. The new `user_pins` and `pin_login_attempts` tables are created when the app starts. Nothing in the existing tables is changed.

```bash
cd /var/www/mahaffeys
git pull
npm run build
pm2 restart mahaffeys
```

Confirm nginx still has `proxy_set_header X-Real-IP $remote_addr;` on the locations that proxy to the app, then reload nginx only if you had to add that line:

```bash
sudo nginx -t && sudo systemctl reload nginx
```

## How to test

1. On the yard Wi-Fi, open the app. The sign-in screen shows **Sign in with PIN**. Sign in with a username and the PIN an administrator saved.
2. On a phone using cell data (Wi-Fi off), open `https://app.mahaffeysusedparts.com`. The PIN button is not there. Username and password still work.
3. A PIN request made from cell data is rejected by the server even if the button is forced.
