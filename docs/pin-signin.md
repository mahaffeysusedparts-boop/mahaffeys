# PIN sign-in

Username and password still work from anywhere. PIN sign-in is an extra option on the yard's own network.

A person taps their name, or types a username, then enters a 4 to 6 digit PIN on the number pad. The PIN is not an account by itself. Two people can choose the same digits. The name tells the app whose PIN to check. A PIN-only button would need every PIN to be unique, and a 4-digit PIN is too easy to guess or collide with across a crew.

PINs are stored with the same scrypt hash the app already uses for passwords. The digits are not saved or written to the log.

Anyone signed in can set or change their own PIN from the account menu. That step asks for the password again, so a PIN session cannot change the PIN by itself. An administrator or yard manager can set or reset someone else's PIN from the account menu, or from User access.

Five wrong PINs for a username, or twenty from one address, lock PIN sign-in for 15 minutes. The password still works.

## Yard network

The office server is `192.168.1.210`. It runs Docker Compose. The `mahaffeys-nginx` container publishes port 8080 and proxies to the `mahaffeys-app` container. The app therefore sees a Docker address such as `172.18.0.5`, not `127.0.0.1` and not the person's phone.

`deploy/docker/nginx.conf` sets `X-Real-IP` to `$remote_addr` on the locations that proxy to the app. That is the address nginx actually accepted. The app trusts that header only when the TCP connection comes from a trusted proxy. The default trusted list is localhost plus `172.16.0.0/12`, which is the range Docker uses for bridge networks. It ignores `X-Forwarded-For`, because a caller can put a fake LAN address at the front of that header and nginx keeps it.

The yard allow-list is still `192.168.1.0/24`. A Docker address is not treated as a yard client. If nginx forgets `X-Real-IP`, PIN sign-in stays off. Do not publish container port 3000. Other containers on the same Docker network can reach the app and could forge `X-Real-IP`; the published door is nginx on 8080.

A normal router port-forward keeps the visitor's public source address, so a phone on cell data is not in `192.168.1.0/24` and does not get PIN sign-in. If the router rewrites every outside connection so it looks like the gateway (`192.168.1.1`) or some other LAN address, those visitors would look like they are on the yard Wi-Fi. Check from a phone with Wi-Fi off. If the PIN button shows on cell data, the router is rewriting the source address.

```bash
PIN_ALLOWED_CIDRS=192.168.1.0/24,127.0.0.1/32,::1/128
PIN_TRUSTED_PROXIES=127.0.0.1/32,::1/128,172.16.0.0/12
```

Compose already passes those defaults. Override them in `.env` only if the yard LAN or the Docker bridge is different. Narrow `PIN_TRUSTED_PROXIES` to the nginx container IP if you want only that one container to be the proxy.

A local `npm run dev` preview treats a missing `X-Real-IP` as the preview computer itself. Production does not.

## After you pull

No manual SQL. The new `user_pins` and `pin_login_attempts` tables are created when the app starts. Existing users keep their passwords and have no PIN until one is set.

```bash
cd /var/www/mahaffeys
git pull origin main
sudo docker compose up --build -d
```

On the yard Wi-Fi, **Sign in with PIN** should show. On a phone using cell data, it should not, and the password should still work.
