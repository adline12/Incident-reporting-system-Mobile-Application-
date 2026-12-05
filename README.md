# Sentinel Incident Reporting System

Cross-platform mobile frontend (Expo / React Native) with a PHP REST API and MySQL/MariaDB database for XAMPP.

## User roles

- **Reporter:** creates an account directly; can submit and follow incident reports.
- **Investigator:** requests access; account stays pending until an administrator approves it.
- **Administrator:** reviews and approves pending investigator access requests. The first administrator is created through a one-time setup form; after that, only signed-in administrators can create more admin accounts.

Registration and sign-in screens include role selection. The backend enforces account status and role; the selection in the app is not an authorization control. The administrator dashboard lists pending investigator accounts and allows an administrator to approve them.

## XAMPP setup

1. Start **Apache** and **MySQL** in the XAMPP Control Panel.
2. Import `api/database/setup.sql` in phpMyAdmin or MySQL. It creates the `incident_reporting` database and authentication tables; it does not guess incident-specific fields.
3. Check the settings in `api/config.php` for your local MySQL host/user/password. Change them if your XAMPP root account has a password.
4. The API is served by Apache at `http://localhost/SRS/api/public/index.php`. Check `http://localhost/SRS/api/public/index.php?route=health` for `{"status":"ok"}` after database setup.
5. Start the app. While no admin account exists, the sign-in screen offers **Set up the first administrator**. Create the account there with a name, email, and password of at least 10 characters, then sign in as Administrator. Once created, the setup option disappears; signed-in administrators can create additional administrator accounts from the dashboard.

## Mobile dependencies and run

Node.js LTS and npm are required. In the project root:

```powershell
cd mobile
npm install
npx expo start
```

Run on an Android emulator from the Expo prompt or with `npx expo start --android`. The app defaults to `http://10.0.2.2/SRS/api/public/index.php` because Android emulators use `10.0.2.2` to reach the host computer. For a physical Android device, create `mobile/.env.local` with `EXPO_PUBLIC_API_BASE_URL=http://<computer-LAN-IPv4>/SRS/api/public/index.php`; both devices must be on the same network and Windows Firewall must allow Apache. Restart Expo after changing the environment variable. iOS simulator uses a host-accessible address such as `http://localhost/SRS/api/public/index.php` when running on the same Mac as the API; the current project setup targets XAMPP on Windows/Android.

The API currently uses plain HTTP for local development. Do not expose it to the internet or use it in production without HTTPS, appropriate CORS restrictions, secure deployment configuration, and operational account-administration controls.
