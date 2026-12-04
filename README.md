# MediCare Plus: Medical Center Appointment Booking

A full-stack web application for a medical center. **Patients** book appointments online, **doctors** manage their schedule and patient records, and the **reception desk** books walk-in and phone appointments. Every booking shows up **in real time** on every open calendar, so a slot can never be booked twice.

> 🇬🇷 [Ελληνική περιγραφή παρακάτω](#-ελληνικά)

![Stack](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)
![Stack](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Stack](https://img.shields.io/badge/Node.js-Express_5-339933?logo=node.js&logoColor=white)
![Stack](https://img.shields.io/badge/MySQL-8.4-4479A1?logo=mysql&logoColor=white)
![Stack](https://img.shields.io/badge/Socket.IO-realtime-010101?logo=socket.io)
![Stack](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)
![Stack](https://img.shields.io/badge/Docker-one_command-2496ED?logo=docker&logoColor=white)

![Doctor profile with live availability calendar](docs/img/doctor.png)

📄 **Project presentation (Greek, PDF):** [docs/MediCare-Plus-Παρουσίαση.pdf](docs/MediCare-Plus-Παρουσίαση.pdf)

---

## Features

### 👤 Patients
- Sign up and sign in (JWT authentication)
- Browse **8 medical specialties**, each with **3 doctors** who have their own profile, experience, office, languages, fee and working hours
- See a doctor's **availability calendar**: a week view with the number of free slots per day, then the free times for the chosen day
- Book an appointment with an optional reason for the visit
- View and cancel upcoming appointments
- Fill in a **health history questionnaire** right after signing up (conditions, allergies, medication, surgeries, other). The doctor sees it before the first visit
- View their **health record**: self-reported entries plus everything their doctors added after each visit. Patients can delete only their own entries, never a doctor's

### 🩺 Doctors
- Register as a doctor (choose specialty, title, office) or sign in
- **Weekly dashboard** of appointments with patient name, age, reason and source (online or reception)
- Open a **patient record** with contact details, visit history and **medical history**, and add or delete entries
- Mark appointments as completed or cancel them
- Set **working hours** per weekday (several blocks per day are allowed), **appointment length** (15–60 min) and **days off**

### 🗂️ Reception desk
- Day view of **all appointments across the center**, filtered by doctor
- **Book at the desk**: specialty → doctor → live calendar → patient
  - search existing patients by name, phone, email or AMKA (social security no.)
  - or register a **walk-in patient without an online account**
- Cancel appointments

### ⚡ Real-time availability
When an appointment is booked or cancelled, by a patient online or by the reception desk, the server pushes an event over **WebSockets (Socket.IO)**:
- every open calendar for that doctor refreshes instantly, and the taken slot flashes and is disabled
- if a patient had **selected that exact slot**, the selection is cleared and they see a warning
- the doctor's dashboard and the reception list refresh on their own

### 🌍 Bilingual UI
Greek 🇬🇷 / English 🇬🇧 with one click (react-i18next). The API returns stable **error codes** that the client translates.

---

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite, React Router, Tailwind CSS 4, react-i18next, lucide icons |
| Backend | Node.js, Express 5, TypeScript, Zod (validation), JWT + bcrypt (auth) |
| Realtime | Socket.IO (rooms per doctor, per staff member, per user) |
| Database | MySQL 8.4 (Docker), `mysql2` with parameterised queries and transactions |

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    P[Patient UI]
    D[Doctor UI]
    R[Reception UI]
  end
  P & D & R -- REST /api --> API[Express API]
  API -- SQL --> DB[(MySQL)]
  API -- "availability:changed<br/>appointments:changed" --> WS[Socket.IO]
  WS -. push .-> P & D & R
```

### How double booking is prevented
Two people may try to book the same slot at the same moment. There are three safeguards:
1. **Transaction + row lock.** Booking runs in a transaction that locks the doctor's row (`SELECT … FOR UPDATE`), so bookings for the same doctor run one at a time. Inside it, the server checks that the slot is in the doctor's schedule, is not on a day off, is in the future, and does not overlap another appointment.
2. **Database constraint.** `appointments` has a generated column `active_flag` (1 while booked, `NULL` once cancelled) and a `UNIQUE (doctor_id, starts_at, active_flag)` key. MySQL itself rejects a second active booking for the same slot, while a cancelled slot can still be booked again.
3. **Live UI.** All clients are told right away, so users rarely even try to pick a slot that is already taken.

### Database schema

```mermaid
erDiagram
  users ||--o| doctors : "is"
  users ||--o| patients : "has account"
  specialties ||--o{ doctors : ""
  doctors ||--o{ doctor_schedules : "weekly hours"
  doctors ||--o{ doctor_time_off : "days off"
  doctors ||--o{ appointments : ""
  patients ||--o{ appointments : ""
  patients ||--o{ medical_history : ""
  doctors |o--o{ medical_history : "recorded by"
```

`patients.user_id` can be `NULL`: walk-in patients registered by the reception desk do not need an online account. The full schema is in [`server/db/schema.sql`](server/db/schema.sql).

---

## Getting started

### ▶️ Quick start: one command (only Docker needed)

Works the same on Windows, macOS and Linux. You only need [Docker Desktop](https://www.docker.com/products/docker-desktop/), no Node.js and no `.env` file.

```bash
docker compose up --build
```

Then open **http://localhost:8080**. The first start takes a few minutes (it builds the images). It then creates the database and loads the demo data on its own. Data persists between restarts.

To reset to fresh demo data, delete the volume and start again:

```bash
docker compose down -v
docker compose up --build
```

| Container | What it runs |
|---|---|
| `mysql` | MySQL 8.4 (also exposed on port 3307 for local development) |
| `api` | Compiled Express + Socket.IO server. Creates the schema and demo data if the database is empty |
| `web` | Production React build served by nginx, which proxies `/api` and `/socket.io` to `api` |

### 🛠️ Development mode (hot reload)

**Requirements:** Node.js 20+ and Docker Desktop.

```bash
# 1. Start only MySQL (port 3307)
docker compose up -d mysql

# 2. API
cd server
cp .env.example .env        # on Windows PowerShell: copy .env.example .env
npm install
npm run db:reset            # creates tables + demo data
npm run dev                 # http://localhost:4000

# 3. Web app (new terminal)
cd client
npm install
npm run dev                 # http://localhost:5173
```

> If `db:reset` fails with *connection lost* on the very first run, MySQL is still initialising. Wait about 15 seconds and run it again.

### Demo accounts
All demo accounts use the password **`Demo1234!`**. The login page has one-click buttons for them.

| Role | Email |
|---|---|
| Patient | `patient@demo.gr` |
| Doctor | `g.papadopoulos@medcenter.gr` (or any of the 24 doctors, e.g. `e.konstantinou@medcenter.gr`) |
| Reception | `reception@medcenter.gr` |

**Try the real-time feature:** open a doctor's page in one browser window, sign in as reception in another (for example in a private window), and book a slot for that doctor. It disappears from the first window right away.

---

## API overview

| Method | Endpoint | Who |
|---|---|---|
| POST | `/api/auth/register`, `/api/auth/register-doctor`, `/api/auth/login` | public |
| GET | `/api/auth/me` | signed in |
| GET | `/api/specialties`, `/api/specialties/:id` | public |
| GET | `/api/doctors?specialtyId=`, `/api/doctors/:id` | public |
| GET | `/api/doctors/:id/availability?from=YYYY-MM-DD&days=7` | public |
| POST | `/api/appointments` | patient (self) / reception (any or new patient) |
| GET | `/api/appointments/mine` | patient |
| PATCH | `/api/appointments/:id/cancel` | owner patient, doctor, reception |
| PATCH | `/api/appointments/:id/complete` | doctor |
| GET | `/api/doctor/appointments?from&to` | doctor |
| GET/PUT | `/api/doctor/schedule` | doctor |
| POST/DELETE | `/api/doctor/time-off` | doctor |
| GET | `/api/patients/me` | patient |
| GET | `/api/patients?q=` | reception |
| GET | `/api/patients/:id` | treating doctor (with history) / reception (contact info only) |
| POST/DELETE | `/api/patients/me/history` | patient (own self-reported entries) |
| POST/DELETE | `/api/patients/:id/history` | treating doctor |
| GET | `/api/reception/appointments?date&doctorId` | reception |

**Access rules:** a doctor can open a patient's record only if that patient has an appointment with them. The reception desk does not see medical history.

## Project structure

```
medical-center-booking/
├── docker-compose.yml          mysql + api + web (one-command start)
├── server/
│   ├── Dockerfile              multi-stage build, auto-initialises the DB
│   ├── db/schema.sql           tables, constraints, indexes
│   └── src/
│       ├── index.ts            Express app + Socket.IO
│       ├── realtime.ts         rooms & broadcast helpers
│       ├── routes/             auth, catalog, appointments, doctor, patients, reception
│       ├── services/           availability engine, appointment queries
│       ├── lib/                auth (JWT, roles), errors, date helpers
│       └── scripts/            initDb, seed (8 specialties × 3 doctors)
└── client/
    ├── Dockerfile              Vite build → nginx
    ├── nginx.conf              SPA routing + /api & WebSocket proxy
    └── src/
        ├── pages/              Home, Auth, Catalog, Patient, Doctor, Reception
        ├── components/         Layout, BookingCalendar, UI kit
        ├── context/            AuthContext
        ├── lib/                api client, socket, hooks, formatting
        └── i18n/               el.ts, en.ts
```

---

## 🇬🇷 Ελληνικά

Web εφαρμογή για ιατρικό κέντρο:

- **Ασθενείς:** εγγραφή/σύνδεση, επιλογή **ειδικότητας** → **γιατρού** → **ημέρας & ώρας** από ημερολόγιο διαθεσιμότητας, προβολή/ακύρωση ραντεβού, **ερωτηματολόγιο ιστορικού υγείας** που βλέπει ο ιατρός πριν από το ραντεβού.
- **Ιατροί:** εγγραφή/σύνδεση, εβδομαδιαίο πρόγραμμα ραντεβού με στοιχεία ασθενή, **φάκελος ασθενή με ιατρικό ιστορικό** (προσθήκη εγγραφών), ορισμός **ωραρίου**, διάρκειας ραντεβού και **ημερών απουσίας**.
- **Γραμματεία:** όλα τα ραντεβού της ημέρας, κλείσιμο ραντεβού **επιτόπου ή τηλεφωνικά**, ακόμη και για ασθενείς **χωρίς λογαριασμό**.
- **Ενημέρωση σε πραγματικό χρόνο:** μόλις κλειστεί ένα ραντεβού (online ή από τη γραμματεία), η ώρα εξαφανίζεται αμέσως από το ημερολόγιο που βλέπουν όλοι οι ασθενείς (WebSockets). Η βάση δεδομένων εμποδίζει επίσης διπλοκρατήσεις με `UNIQUE` constraint.
- **Δίγλωσσο περιβάλλον** Ελληνικά/Αγγλικά.

**Εκκίνηση με μία εντολή** (χρειάζεται μόνο Docker, σε οποιοδήποτε λειτουργικό): `docker compose up --build` και μετά ανοίξτε το http://localhost:8080. Για ανάπτυξη με hot reload, δείτε το [Getting started](#getting-started). Κωδικός για όλους τους demo λογαριασμούς: `Demo1234!`.

---

*Portfolio project: React · Node.js · TypeScript · MySQL · Socket.IO*
