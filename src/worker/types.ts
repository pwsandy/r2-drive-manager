export type Bindings = {
  DRIVE_USERNAME: string
  DRIVE_PASS: string
  SESSION_SIGNING_KEY: string
  COOKIE_SECURE: string
  DB?: D1Database
}

export type Env = {
  Bindings: Bindings
  Variables: {
    user: Record<string, any>
  }
}
