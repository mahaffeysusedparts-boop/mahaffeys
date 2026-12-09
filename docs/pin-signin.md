# PIN sign-in

Username and password still work from anywhere. PIN sign-in is an extra option on the yard's own network.

A person taps their name, or types a username, then enters a 4 to 6 digit PIN on the number pad. The PIN is not an account by itself. Two people can choose the same digits. The name tells the app whose PIN to check. A PIN-only button would need every PIN to be unique, and a 4-digit PIN is too easy to guess or collide with across a crew.

PINs are stored with the same scrypt hash the app already uses for passwords. The digits are not saved or written to the log.

Anyone signed in can set or change their own PIN from the account menu. That step asks for the password again, so a PIN session cannot change the PIN by itself. An administrator or yard manager can set or reset someone else's PIN from the account menu, or from User access.

Five wrong PINs for a username, or twenty from one address, lock PIN sign-in for 15 minutes. The password still works.

## Yard network

The office server is `192.168.1.210`. Nginx forwards the browser to the app at `127.0.0.1:3000`, so the app always sees localhost unless it reads the client address nginx recorded.

```nginx
proxy_set_header X-Real-IP $remote_addr;
```

`$remote_addr` is the address nginx actually accepted. The app trusts that header only when the connection to the app comes from a trusted proxy (by default `127.0.0.1` and `::1`). It ignores `X-Forwarded-For`. If `X-Real-IP` is missing, PIN sign-in stays off, including for the public site.

Allowed networks default to `192.168.1.0/24` plus localhost.

```bash
PIN_ALLOWED_CIDRS=192.168.1.0/24,127.0.0.1/32,::1/128
PIN_TRUSTED_PROXIES=127.0.0.1/32,::1/128
```

Docker Compose is different: the app sees the nginx container, not `127.0.0.1`. Set `PIN_TRUSTED_PROXIES` to that container's address, and do not publish port 3000.

A local `npm run dev` preview treats a missing `X-Real-IP` as the preview computer itself, so you can try the PIN screen there. Production does not. If production nginx forgets the header, PIN sign-in stays off.

## After you pull

No manual SQL. The new `user_pins` and `pin_login_attempts` tables are created when the app starts. Existing users keep their passwords and have no PIN until one is set.

```bash
cd /var/www/mahaffeys
git pull
npm run build
pm2 restart mahaffeys
```

If nginx does not already set `X-Real-IP` to `$remote_addr`, add that line and reload:

```bash
sudo nginx -t && sudo systemctl reload nginx
```

On the yard Wi-Fi, **Sign in with PIN** should show. On a phone using cell data, it should not, and the password should still work.
