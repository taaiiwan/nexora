# Opening Nexora from other devices on your own network

Purpose: compare this build with other versions of the site from your phone, tablet or another laptop,
on a network you trust (home or office Wi-Fi). This is **not** a way to put Nexora on the internet.

## Why it has to run on your computer

Nexora's cloud workspace has no route into your home network, and it cannot change your computer's
firewall or read its address. So the steps below are run by you, on the computer that will host the site.
Nothing here needs a router setting, an account or a secret.

## Steps

1. **Build** (once, and after any change): `node scripts/build.cjs`
2. **Start it for the network**: `node scripts/serve.cjs --lan --port 3000`
   It prints the addresses to use, for example `http://192.168.1.23:3000`. Only private addresses
   (`192.168.x.x`, `10.x.x.x`, `172.16–31.x.x`) are listed. The default, without `--lan`, listens on
   `127.0.0.1` only and nothing else on the network can reach it.
3. **Allow it through your firewall if asked.** Allow Node.js on **Private** networks only, never Public.
   - Windows: when the "Windows Defender Firewall has blocked some features" box appears, tick *Private
     networks* only and click Allow.
   - macOS: System Settings > Network > Firewall. If it is on, allow incoming connections for Node when prompted.
   - Linux (ufw): `sudo ufw allow from 192.168.1.0/24 to any port 3000 proto tcp` (use your own network range).
4. **Open the address** on the other device. It must be on the same Wi-Fi or network. Guest Wi-Fi networks
   often isolate devices from each other; if the page will not load, that is the usual reason.
5. **Stop it** with Ctrl+C when you are done, and remove any firewall rule you added.

To compare several versions side by side, serve each on its own port (`--port 3000`, `--port 3001`, ...).

## What to expect

- **Each device keeps its own data.** In demo mode, accounts and Nexorans are stored in that browser, so a
  Nexoran made on your laptop does not appear on your phone.
- Plain `http` on a local address is fine for looking and testing. Browsers treat it as not secure, and
  some features that need `https` (installing the site as an app, for example) will not work from a
  network address.
- The server only hands out the files in `dist`, read-only. It refuses to start in network mode if the
  folder holds `package.json` or a `.env` file, and the build fails if it finds a key-shaped string, so no
  secrets are served. It never loads `.env` files.

## What not to do

- Do not forward a router port to this machine, and do not use a tunnelling service to share it.
- Do not run it with a folder other than `dist`.
- Do not leave it running on a shared or public network (a cafe, a hotel, an airport).

## Checking it from another device

Open `http://<address>:3000` and check: the landing page loads with the sculpture; the menu opens on a
phone; Create a Nexoran, chat, publish and Explore work; the layout fits without sideways scrolling.
The automated browser tests already check these at 320, 390, 768, 1280 and 1920 px wide, but they run on
one machine, so a check on your real devices is still worth doing.
