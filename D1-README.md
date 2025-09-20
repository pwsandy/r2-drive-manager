# Setting Up the D1 Database

Follow these steps to initialize and configure the D1 database for your project.

## Setup D1 Database via Wrangler

### 1. Create the Database via Wrangler

Run the following command to create a new D1 database:
```bash
wrangler d1 create <DATABASE_NAME>
```
Replace `<DATABASE_NAME>` with your desired database name.

### 2. Add the Database to `wrangler.toml`
Update your `wrangler.toml` file to include the D1 binding:

```toml
[[d1_databases]]
binding = "DB" # dont change this
database_name = "<DATABASE_NAME>" # Name of the database
database_id = "<DATABASE_ID>" # database ID
```
Replace `<DATABASE_NAME>` and `<DATABASE_ID>` with appropriate values.

### 3. Apply Migrations
Apply the migrations to your database:
```bash
wrangler d1 migrations apply <DATABASE_NAME>
```

### 4. Verify the Setup
Test the connection to ensure everything is working:
```bash
wrangler d1 list
```
Your D1 database is now set up and ready to use!



## Setup D1 Database via Cloudflare Dashboard.

### 1. Create Database via Dashboard

### 2. Copy Name and ID to wrangler.toml

```toml
[[d1_databases]]
binding = "DB" # dont change this
database_name = "<DATABASE_NAME>" # Name of the database
database_id = "<DATABASE_ID>" # database ID
```