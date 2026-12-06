# NodeCMS

A custom, WordPress-inspired **Content Management System built from scratch** with Node.js, Express, MySQL and EJS.

Built as a final-year internship project at Celeuma Creative Agency (Viseu, Portugal) for the BSc in Computer Engineering at ESTGV / Instituto Politécnico de Viseu (Feb–Jun 2026).

**Live demo:** https://projectoestagiofinal.onrender.com

---

## About

NodeCMS lets non-technical users manage a website's content through a full administration panel, while giving developers a clean, extensible MVC codebase. Content types, taxonomies and custom fields are created from the UI, with no code changes, and the whole thing is rendered server-side (SSR) for fast loads and good SEO.

The database schema is deliberately inspired by WordPress (`wp_posts` with a `post_type` discriminator, taxonomies, EAV-style post meta), which keeps the data model proven and eases future migrations.

## Features

**Content management**
- Posts, pages and **Custom Post Types** created from the admin UI (e.g. events, news, podcasts), with a single dynamic route (`/admin/cpt/:postType`) serving every type
- **Taxonomies** (categories and terms) that can be shared across several content types
- **Custom Fields** (text, number, URL, email, checkbox, textarea, date), grouped per content type and stored as EAV
- Rich-text editor with live preview and image insertion from the media library
- **Revision history** with side-by-side visual diff and one-click restore
- **Scheduled publishing** (future-dated posts are published automatically) and a `pending` review state for contributors
- Rename the built-in post/page types at any time, with automatic data migration

**Users and security**
- **JWT authentication** (7-day token in an HTTP-only cookie plus server session), bcrypt password hashing (cost 12)
- **Granular RBAC**: permissions per resource and level (read/write), custom roles, and an `own_content_only` restriction
- Permissions are reloaded from the database on every request, so changes apply immediately
- Password recovery by e-mail with single-use, 1-hour tokens and protection against user enumeration
- The first registered user automatically becomes administrator (like a WordPress install)

**Site building**
- **Media library** with Cloudinary storage (images, PDF, MP4, SVG; 10 MB limit)
- **Navigation menus** with nesting, drag-and-drop ordering and custom locations (header, footer, sidebar...)
- Site settings (title, description, icon, search-engine visibility with a dynamic `robots.txt`)
- Public frontend with paginated listings, post/page/CPT views, taxonomy archives, optional sidebar layout, 404/500 pages and a light/dark theme toggle

## Tech stack

| Area | Technology |
|---|---|
| Runtime / framework | Node.js 18+, Express 4 |
| Templates | EJS (server-side rendering, MPA) |
| Database | MySQL 8.4 via `mysql2` (plain SQL, connection pool, no ORM) |
| Auth / security | `jsonwebtoken`, `bcryptjs`, `express-session`, `cookie-parser` |
| Media | `multer` + `multer-storage-cloudinary` (Cloudinary) |
| E-mail | `nodemailer` (SMTP) |
| Content utilities | `marked`, `diff`, `slugify` |
| Hosting | Render (app) + Cloudinary (media) |

## Architecture

The app follows a strict **MVC** layout with an extra service layer:

```
cms/
├── server.js          # Entry point: Express setup, middleware, scheduler
├── db.js              # MySQL connection pool
├── middleware/        # auth (JWT + RBAC), flash messages, sidebar data
├── routes/            # URL -> controller mapping
├── controllers/       # Use-case logic
├── services/          # Cross-model business logic (posts, menus, ...)
├── models/            # Database access per entity
├── utils/             # Shared helpers (slug generation)
├── views/             # EJS templates: admin/, frontend/, partials/
└── public/            # CSS and client-side JS
```

Request flow: body/cookie/session parsing -> flash and global settings -> `requireAuth` (JWT check + fresh permissions from the DB) -> `requirePermission` -> controller -> EJS view.

The database (`cms_database`) has 17 tables, including `wp_posts`, `registers` (users), `post_types`, `categories`, `terms`, `field_groups`, `fields`, `post_meta`, `menus`, `menu_itens`, `roles`, `role_permissions`, `site_settings`, `password_resets` and `media`.

## Getting started

**Prerequisites:** Node.js 18+, MySQL 8.x (for example via [Laragon](https://laragon.org/)) and Git.

```bash
# 1. Clone and install
git clone https://github.com/Hugo-Freitas-EI/NodeCMS_Hugo.git
cd NodeCMS_Hugo/cms
npm install
```

```sql
-- 2. Create the database
CREATE DATABASE cms_database CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

```bash
# 3. Import the schema
mysql -u root -p cms_database < BDEstagio.sql
```

**4. Create a `.env` file** inside `cms/`:

```env
# Database
DB_HOST=127.0.0.1
DB_USER=root
DB_PASSWORD=
DB_NAME=cms_database

# Security (use long random strings in production)
SESSION_SECRET=change_me
JWT_SECRET=change_me_too

# Server
PORT=3001
SITE_URL=http://localhost:3001

# E-mail for password recovery (e.g. Gmail with an App Password)
MAIL_HOST=smtp.gmail.com
MAIL_PORT=587
MAIL_USER=you@example.com
MAIL_PASS=your_app_password
MAIL_FROM=NodeCMS <you@example.com>

# Cloudinary (required for media uploads)
CLOUDINARY_CLOUD_NAME=your_cloud_name
CLOUDINARY_API_KEY=your_api_key
CLOUDINARY_API_SECRET=your_api_secret
```

```bash
# 5. Run
npm run dev      # development (nodemon)
npm start        # production
```

Open http://localhost:3001/admin/login and register the first user. It becomes the administrator automatically.

## Deployment

The live demo runs on **Render** (`npm install` + `node server.js`, automatic deploy on every push) with the same environment variables as above. Because Render's filesystem is ephemeral, uploads go straight to **Cloudinary** instead of local disk.

## Engineering challenges solved

- **Ephemeral filesystem in production:** replaced local disk storage with Cloudinary so uploads survive restarts and redeploys.
- **Renaming system content types without breaking permissions or URLs:** introduced an immutable internal `sysKey` decoupled from the visible name, plus an automatic data migration.
- **N+1 queries on the homepage:** load all terms for a page of posts in one `IN (...)` query and group them in memory (2 queries regardless of page size).
- **Permissions for new Custom Post Types:** dynamic `cpt.<name>` permission keys, so a new type shows up in the role editor immediately.
- **Inserting media into the editor without a page reload:** a small internal JSON endpoint consumed with `fetch()`.

## Roadmap

- Automated tests (unit and integration)
- Rate limiting on authentication endpoints
- REST API for external consumers
- OAuth / social login (columns already reserved in the users table)
- Richer editor (block-based or TinyMCE/Tiptap), comments and i18n
- Migration to an ORM

## Author

**Hugo Freitas**: BSc in Computer Engineering, ESTGV / IPV
[LinkedIn](https://www.linkedin.com/in/hugohenriquefreitas/) · [GitHub](https://github.com/Hugo-Freitas-EI)

## License

No open-source license has been applied to this repository.
