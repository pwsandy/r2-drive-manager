# R2 Drive for cloudflare

R2 Drive management. Manage yout R2 Storage bucket from the dashboard.

## Key Features

- **Security**
  - JWT Authentication
  - Self-hosted on Cloudflare

- **File Management**
  - Support private and public bucket ( Set your custom domain to expose public bucket )
  - Manage multiple bucket across different accounts.
  - Folder creation and organization.
  - Multi upload and delete file.
  - Large upload not tested yet.

## Build with

<!-- dash-content-start -->

- [**React**](https://react.dev/) - A modern UI library for building interactive interfaces
- [**Vite**](https://vite.dev/) - Lightning-fast build tooling and development server
- [**Hono**](https://hono.dev/) - Ultralight, modern backend framework
- [**Cloudflare Workers**](https://developers.cloudflare.com/workers/) - Edge computing platform for global deployment
- [**D1**](https://developers.cloudflare.com/d1/) - The serverless database.


## Development

Install dependencies:

```bash
npm install
```

Start the development server with:

```bash
npm run dev
```

Your application will be available at [http://localhost:5173](http://localhost:5173).

## Workers Deploy

Set Secrets in Workers Secrets :

- DRIVE_USERNAME=YOUR_SECRETS
- DRIVE_PASS=YOUR_PASS
- SESSION_SIGNING_KEY=YOUR_KEY

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.