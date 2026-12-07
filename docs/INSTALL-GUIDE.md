# Install and run ClientHarbour: a step-by-step guide

This guide is for anyone, including people who have never used a terminal. Follow the parts in order. Each step says exactly what to click or type.

**Time needed:** about 30 minutes the first time, most of it waiting for downloads.

**What you will end up with:** ClientHarbour running on your own computer, opened in your web browser at `http://localhost`. Your data stays on your computer. Part 10 explains how to put it on a server so your whole team can use it.

## Contents

- [Before you start](#before-you-start)
- [Part 1. Install Docker Desktop](#part-1-install-docker-desktop)
- [Part 2. Download ClientHarbour](#part-2-download-clientharbour)
- [Part 3. Open a terminal in the ClientHarbour folder](#part-3-open-a-terminal-in-the-clientharbour-folder)
- [Part 4. Run the setup](#part-4-run-the-setup)
- [Part 5. Sign in and create your first account](#part-5-sign-in-and-create-your-first-account)
- [Part 6. Add your team](#part-6-add-your-team)
- [Part 7. Bring in your leads](#part-7-bring-in-your-leads)
- [Part 8. Connect email (Gmail, Outlook or any mailbox)](#part-8-connect-email-gmail-outlook-or-any-mailbox)
- [Part 9. Everyday use: stop, start, update, back up](#part-9-everyday-use-stop-start-update-back-up)
- [Part 10. Put it online for your team](#part-10-put-it-online-for-your-team)
- [Part 11. Troubleshooting](#part-11-troubleshooting)
- [Part 12. Remove ClientHarbour](#part-12-remove-clientharbour)

---

## Before you start

You need:

- A computer with **macOS 13 or newer**, or **Windows 10 or 11 (64-bit)**.
- At least **8 GB of memory** and **10 GB of free disk space**.
- An internet connection for the downloads.
- Permission to install apps on the computer (an administrator password).

Two words you will see:

- **Terminal** (Mac) or **PowerShell** (Windows): a window where you type commands. You type a line, press **Enter**, and wait until it finishes.
- **Docker**: a free app that runs ClientHarbour and its database in sealed boxes called *containers*, so you don't have to install anything else.

> **Tip:** In this guide, a grey box like the one below is a command. Copy it exactly (select it, then Cmd+C on a Mac or Ctrl+C on Windows), paste it into the terminal (Cmd+V or Ctrl+V) and press Enter.
>
> ```
> example command
> ```

---

## Part 1. Install Docker Desktop

### On a Mac

1. Find out which chip your Mac has: click the **Apple menu** (top left) › **About This Mac**. Next to **Chip** you will see *Apple M1/M2/M3/M4...* or next to **Processor** you will see *Intel*.
2. Go to <https://www.docker.com/products/docker-desktop/> and click **Download for Mac**. Choose **Apple Silicon** if you have an M chip, or **Intel Chip** if you have Intel.
3. Open the downloaded file **Docker.dmg** (in your Downloads folder).
4. Drag the **Docker** whale icon onto the **Applications** folder.
5. Open **Applications** and double-click **Docker**. If macOS asks "Are you sure you want to open it?", click **Open**.
6. Accept the Docker agreement. Choose **Use recommended settings** and enter your Mac password if asked.
7. You can skip signing in to Docker (click **Skip** or **Continue without signing in**).
8. Wait until the bottom left of the Docker window shows a green **Engine running**. This can take a minute.

### On Windows

1. Go to <https://www.docker.com/products/docker-desktop/> and click **Download for Windows (AMD64)**. (If your computer has an ARM processor, such as a Surface Pro X or Snapdragon laptop, choose **ARM64**.)
2. Open **Docker Desktop Installer.exe** from your Downloads folder. Click **Yes** if Windows asks for permission.
3. Keep **Use WSL 2 instead of Hyper-V** ticked and click **OK**.
4. When it says **Installation succeeded**, click **Close and restart**. Your computer restarts.
5. After the restart, Docker Desktop opens by itself (if not, open it from the Start menu). Accept the agreement.
6. If a window asks you to update **WSL**, click the link or open PowerShell (see Part 3) and type `wsl --update`, then press Enter. Restart Docker Desktop afterwards.
7. You can skip signing in to Docker.
8. Wait until the bottom left of the Docker window shows a green **Engine running**.

> **Is Docker free?** Docker Desktop is free for personal use, education, and businesses with fewer than 250 employees and under USD 10 million in yearly revenue. Larger companies need a paid Docker plan, or can run ClientHarbour on a Linux server where Docker Engine is free (Part 10).

**Leave Docker Desktop running** whenever you use ClientHarbour. You can close its window; it keeps running in the menu bar (Mac) or system tray (Windows).

---

## Part 2. Download ClientHarbour

The easiest way, no extra tools needed:

1. Go to <https://github.com/akashkhizar78/clientharbour>.
2. Click the green **Code** button, then **Download ZIP**.
3. Open your **Downloads** folder and unzip the file:
   - **Mac:** double-click `clientharbour-main.zip`.
   - **Windows:** right-click `clientharbour-main.zip` › **Extract All...** › **Extract**.
4. You now have a folder called **clientharbour-main**. Move it to your **Documents** folder so it doesn't get deleted with old downloads. (Inside it there may be a second folder with the same name: use the inner one, the one that contains `docker-compose.yml`.)

> **If you know Git:** `git clone https://github.com/akashkhizar78/clientharbour.git` does the same and makes updating easier (Part 9).

---

## Part 3. Open a terminal in the ClientHarbour folder

### On a Mac

1. Open **Finder** and go to **Documents**, so you can see the **clientharbour-main** folder.
2. Right-click (or Control-click) the folder › **New Terminal at Folder**.
   - Don't see it? Open **Terminal** instead (press **Cmd+Space**, type `Terminal`, press Enter), type `cd ` (with a space after it), then drag the **clientharbour-main** folder into the Terminal window and press Enter.
3. Check you are in the right place: type `ls` and press Enter. You should see names like `docker-compose.yml`, `backend`, `frontend`, `scripts`.

### On Windows

1. Open **File Explorer** and go to **Documents › clientharbour-main** (the folder that contains `docker-compose.yml`).
2. Click once in the address bar at the top (where it shows the folder path), type `powershell` and press **Enter**. A blue or black PowerShell window opens in this folder.
3. Check you are in the right place: type `dir` and press Enter. You should see `docker-compose.yml`, `backend`, `frontend`, `scripts`.

Keep this window open for the next part.

---

## Part 4. Run the setup

The setup script does four things for you: checks Docker, creates your private settings file (`.env`) with strong random passwords, starts ClientHarbour, and helps you create your first account.

**Mac:** paste this and press Enter:

```bash
bash scripts/setup.sh
```

**Windows:** paste this and press Enter:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
```

What happens next:

1. **"Checking Docker"**: if it says Docker is not running, open Docker Desktop, wait for **Engine running**, and run the command again.
2. **"Creating your settings file"**: done automatically. The file `.env` holds your database password and the key that encrypts email connections. **Never share or upload this file.**
3. **"Starting ClientHarbour"**: the first time, Docker downloads and builds everything. Expect **3 to 10 minutes** of scrolling text. This is normal.
4. **"Your first account"**: the script asks you to choose:
   - **1** creates your administrator account. Type your email, press Enter, type your full name, press Enter. Then type a password (at least 10 characters) and press Enter. **Nothing appears on screen while you type the password. That is normal.** Type it a second time to confirm.
   - **2** loads demo data (made-up leads and team members) so you can look around. Sign in with `admin@demo.clientharbour.app` and password `demo-password-123`. Don't use demo data for real work; see Part 12 to start fresh.
   - **3** skips this; Part 5 shows how to do it later.

When you see **"Done. Open http://localhost in your browser."**, you are finished with the terminal.

<details>
<summary><b>Prefer to do it by hand? (manual steps)</b></summary>

1. Make a copy of `.env.example` named `.env` (Mac: `cp .env.example .env`; Windows: `copy .env.example .env`).
2. Open `.env` in a text editor (Mac: `open -e .env`; Windows: `notepad .env`).
3. Replace `change-me` after `POSTGRES_PASSWORD=` with a long random password, and replace the value after `SECRET_KEY=` with at least 32 random letters and numbers. A password manager can generate both. Save and close.
4. Start: `docker compose up -d --build`
5. Wait 1 to 2 minutes after it finishes, then create your administrator:
   `docker compose exec api python -m app.cli create-admin --email you@example.com --name "Your Name"`

</details>

---

## Part 5. Sign in and create your first account

1. Open your web browser (Chrome, Edge, Safari or Firefox) and go to **<http://localhost>**.
2. Sign in with the email and password you chose in Part 4.

**Skipped account creation in Part 4?** In the terminal (Part 3), run this with your own email and name:

```
docker compose exec api python -m app.cli create-admin --email you@example.com --name "Your Name"
```

**Want demo data later?** Run `docker compose exec api python -m app.cli seed-demo`.

**Forgot the administrator password?** Create a second administrator with the command above (using a different email), sign in with it, and set a new password for the first one in **Settings › Team › Edit**.

---

## Part 6. Add your team

Only an **Admin** can add people.

1. Click **Settings** (bottom of the left menu) › **Team**.
2. Click **+ Add team member**.
3. Fill in their **full name**, **email**, a **temporary password** (at least 10 characters), their **role**, and their **default commission %**.
4. Click **Save**, then send them the web address, their email and the temporary password in a private message. They can change it by clicking their name (bottom left) › **Change password**.

The four roles:

| Role | Can see and do |
|---|---|
| **Admin** | Everything, including users, settings, imports and exports |
| **Manager** | All leads and numbers, sets quotas. Can't change users or settings |
| **Closer** | Only leads where they are the closer, and only their own commission |
| **Setter** | Only leads where they are the setter, logs daily calls and conversations |

To manage people later, open **Settings › Team** and click **Edit** next to a person. You can change their name, email, role or commission, type a **New password** to reset it, or untick **Active** to deactivate them. Deactivating signs them out everywhere at once and blocks access, while their leads and history stay. Set monthly quotas in **Settings › Quotas**. Every sign-in, change and export is recorded in **Settings › Audit log**.

---

## Part 7. Bring in your leads

Click **Import** in the left menu. There are four ways in:

1. **Upload a file**: a CSV or Excel (.xlsx) file up to 5 MB. Exports from HubSpot, Salesforce and Pipedrive work as they are.
2. **Copy and paste**: select the cells in Excel, Numbers or Google Sheets (including the header row), copy, and paste into the box.
3. **Google Sheets link**: in Google Sheets click **Share** › under **General access** choose **Anyone with the link** › **Copy link**, and paste it.
4. **Add one lead**: type a single lead in by hand.

Then:

- **Match columns.** ClientHarbour reads your column names (and, for unclear ones, the values inside them) and picks a matching field for each. Check each row. Use the drop-down to change a match, or choose **Don't import** to leave a column out.
- **Review.** You see how many leads are ready, which are duplicates (same email or phone as an existing lead, so they're skipped) and which rows have problems.
- **Import.** Only now is anything saved.

Click **Download template** at the top of the Import page if you want a ready-made spreadsheet to fill in.

---

## Part 8. Connect email (Gmail, Outlook or any mailbox)

Once connected, you can email a lead from their card (**Email** tab), pick a template, and the email is saved on the lead's timeline. Each person connects their **own** mailbox on the **Connectors** page. ClientHarbour can only **send**; it never reads your inbox.

There are two ways. **Option A is simpler and works for everyone.**

### Option A: any mailbox with an app password (5 minutes, per person)

An *app password* is a separate password just for one app, so you never give ClientHarbour your real password.

**Gmail (personal or Google Workspace):**

1. Turn on 2-Step Verification if it isn't already: <https://myaccount.google.com/signinoptions/twosv>.
2. Go to <https://myaccount.google.com/apppasswords>. (If the page says the setting isn't available, your Workspace administrator has turned app passwords off; use Option B.)
3. Type a name such as `ClientHarbour` and click **Create**. Copy the 16-letter password shown.
4. In ClientHarbour open **Connectors** › **Outlook, Zoho or any other mailbox (SMTP)** › **Set up**. Choose **Gmail (app password)**, paste the app password, and click **Connect**.

**Outlook / Microsoft 365:** choose **Outlook / Microsoft 365** and use your email password or an app password from <https://account.microsoft.com/security>. Many company accounts have this sending method (called *SMTP AUTH*) switched off; your IT administrator can turn it on for your mailbox.

**Zoho and others:** choose the preset or **Other** and copy the SMTP server, port and security setting from your email provider's help pages.

Then click **Send me a test email** to check it works.

### Option B: "Connect Gmail" button (one-time setup by the administrator)

This adds a **Connect Gmail** button so people sign in with Google instead of using app passwords. The administrator sets it up once in Google Cloud (free, about 15 minutes).

> **Which kind of account?** This works best for a **Google Workspace** company account (an address at your own domain), where you can mark the app **Internal**. With personal @gmail.com accounts, Google keeps the app in *Testing* mode and ends its access every 7 days, so people would have to reconnect each week. For personal Gmail, use Option A.

1. Go to <https://console.cloud.google.com/> and sign in with your Workspace account.
2. At the top, click the project picker › **New project**. Name it `ClientHarbour` › **Create**. Make sure it is selected.
3. In the search bar at the top, type **Gmail API**, open it and click **Enable**.
4. In the search bar, type **Google Auth Platform** and open it. Click **Get started**:
   - **App name:** `ClientHarbour`. **User support email:** your email. **Next**.
   - **Audience:** choose **Internal**. **Next**.
   - **Contact information:** your email. **Next**, tick the agreement, **Create**.
5. In the left menu click **Data Access** › **Add or remove scopes**. In the filter, type `gmail.send`, tick **.../auth/gmail.send**, click **Update**, then **Save**.
6. In the left menu click **Clients** › **Create client**:
   - **Application type:** Web application. **Name:** `ClientHarbour`.
   - Under **Authorised redirect URIs** click **Add URI** and paste the address shown on ClientHarbour's **Connectors** page. It looks like `http://localhost/api/connectors/gmail/callback` on your computer, or `https://crm.yourcompany.com/api/connectors/gmail/callback` on a server.
   - Click **Create**. Copy the **Client ID** and **Client secret** that appear.
7. Open your `.env` file (Mac: `open -e .env`; Windows: `notepad .env` in the ClientHarbour folder) and paste them after the equals signs:
   ```
   GOOGLE_CLIENT_ID=paste-the-client-id-here
   GOOGLE_CLIENT_SECRET=paste-the-client-secret-here
   ```
   Save the file.
8. Restart ClientHarbour so it reads the new settings: `docker compose up -d`
9. Open **Connectors**, click **Connect Gmail**, choose your account and click **Allow**.

> **Keep `SECRET_KEY` in `.env` the same forever.** It encrypts everyone's saved email connections. If it changes, everyone has to reconnect their email.

---

## Part 9. Everyday use: stop, start, update, back up

Run these in a terminal opened in the ClientHarbour folder (Part 3). Docker Desktop must be running.

| I want to... | Command |
|---|---|
| Stop ClientHarbour | `docker compose stop` |
| Start it again | `docker compose start` |
| See whether it's running | `docker compose ps` (all should say *running* or *healthy*) |
| See error messages | `docker compose logs api --tail 50` |

**After restarting your computer:** open Docker Desktop. ClientHarbour starts by itself once Docker is running. Then open <http://localhost>.

### Update to the newest version

Your data is kept during updates.

1. Make a backup first (below).
2. Get the new files:
   - **If you downloaded the ZIP:** download it again (Part 2), and copy your old `.env` file into the new folder. Then open the terminal in the **new** folder. (Mac: files starting with a dot are hidden in Finder; press **Cmd+Shift+.** to show them.)
   - **If you used Git:** `git pull`
3. Rebuild and restart: `docker compose up -d --build`

### Back up your data

All your data is in the PostgreSQL database inside Docker. These two commands work the same on Mac and Windows. They save a copy named `backup.sql` in the ClientHarbour folder:

```
docker compose exec -T db pg_dump -U clientharbour -f /tmp/backup.sql clientharbour
docker compose cp db:/tmp/backup.sql backup.sql
```

Rename the file to include the date (for example `backup-2026-12-07.sql`) and copy it somewhere safe, such as an external drive or your company's cloud storage. It contains personal data about your leads, so keep it private.

### Restore a backup

This **replaces** all current data with the backup. Put the backup file in the ClientHarbour folder, named `backup.sql`, then run these four commands one at a time:

```
docker compose cp backup.sql db:/tmp/backup.sql
docker compose exec -T db psql -U clientharbour -d postgres -c "DROP DATABASE clientharbour WITH (FORCE);" -c "CREATE DATABASE clientharbour OWNER clientharbour;"
docker compose exec -T db psql -U clientharbour -q -f /tmp/backup.sql clientharbour
docker compose restart api
```

---

## Part 10. Put it online for your team

On your own computer, only you can open ClientHarbour. For a team, run it on a small server ("VPS") with a web address. This needs some technical comfort; a freelancer can do it in an hour.

1. **Rent a Linux server** with 2 GB of memory or more (Ubuntu 24.04), for example from Hetzner, DigitalOcean, UpCloud or OVHcloud. Pick a data centre in your region (an EU one if you have customers in Europe).
2. **Get a domain name** such as `crm.yourcompany.com`, and in your domain provider's DNS settings add an **A record** pointing it to the server's IP address.
3. **Install Docker Engine** on the server by following <https://docs.docker.com/engine/install/ubuntu/>.
4. **Open only ports 80 and 443** (and 22 for SSH) in the server's firewall.
5. **Get ClientHarbour on the server:** `git clone https://github.com/akashkhizar78/clientharbour.git && cd clientharbour`
6. **Run the setup:** `bash scripts/setup.sh`. Before step 3 of the script, or afterwards, edit `.env` (`nano .env`) and set:
   ```
   SITE_ADDRESS=crm.yourcompany.com
   FRONTEND_ORIGIN=https://crm.yourcompany.com
   COOKIE_SECURE=true
   ```
   Then run `docker compose up -d`. ClientHarbour gets a free HTTPS certificate automatically.
7. Open `https://crm.yourcompany.com`, sign in, and add your team (Part 6).
8. **Back up every night** (Part 9) to storage outside the server, and test a restore once.

---

## Part 11. Troubleshooting

| What you see | What to do |
|---|---|
| `Cannot connect to the Docker daemon` or `failed to connect to the docker API` | Docker Desktop isn't running. Open it and wait for **Engine running**. |
| `command not found: docker` (Mac) or `docker is not recognized` (Windows) | Docker isn't installed, or the terminal was opened before installing it. Close the terminal, open a new one, and try again. |
| `no configuration file provided: not found` | The terminal isn't in the ClientHarbour folder. Go back to Part 3. |
| `port is already allocated` or `address already in use` for port 80 | Another program uses port 80. In `.env`, set `HTTP_PORT=8080` and `FRONTEND_ORIGIN=http://localhost:8080`, run `docker compose up -d`, and open <http://localhost:8080>. |
| The browser says "This site can't be reached" | Wait 1 to 2 minutes after starting, then reload. Check `docker compose ps`. |
| Signing in says "Too many attempts" | Wait a few minutes; it protects against password guessing. |
| `A user with that email already exists` | That email is already registered. Sign in with it, or use another email. |
| Connectors says email is switched off | `SECRET_KEY` in `.env` is missing or still the example value. Set at least 32 random characters, then `docker compose up -d`. |
| Email: "Gmail access was revoked or expired" or "Reconnect your email" | Click **Disconnect**, then connect again. With personal Gmail and Option B, this happens every 7 days; use Option A instead. |
| Email: "The email server rejected the username or password" | The app password is wrong or was deleted. Create a new one (Part 8, Option A). |
| `redirect_uri_mismatch` from Google | The address in Google Cloud doesn't exactly match the one on the Connectors page. Copy it again (Part 8, Option B, step 6). |
| Google Sheets import: "The sheet isn't shared publicly" or "Couldn't read the sheet" | In Google Sheets, set **Share › General access** to **Anyone with the link**. |
| Something else | Run `docker compose logs api --tail 100`, and open an issue on GitHub with the output (remove any emails or names first). |

---

## Part 12. Remove ClientHarbour

**Stop it but keep the data:** `docker compose down`

**Delete everything, including all leads (can't be undone):** make a backup first, then:

```
docker compose down --volumes
```

Then delete the ClientHarbour folder. To remove Docker too: on a Mac drag **Docker** from Applications to the Bin; on Windows go to **Settings › Apps** and uninstall **Docker Desktop**.

**Start fresh after trying the demo data:** run `docker compose down --volumes`, then `docker compose up -d` and create your administrator again (Part 5).
