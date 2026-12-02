import { useState, type FormEvent } from "react"
import { authConfigured, supabase } from "./lib/supabase"

type Mode = "login" | "signup"

/** Traduce los códigos de error de Supabase Auth a mensajes claros. */
function describeError(error: { code?: string; message: string; status?: number }): string {
  switch (error.code) {
    case "invalid_credentials":
      return "El correo o la contraseña no son correctos."
    case "user_already_exists":
    case "email_exists":
      return "Ese correo ya tiene una cuenta. Probá iniciar sesión."
    case "weak_password":
      return "La contraseña es muy débil. Usá al menos 8 caracteres."
    case "email_not_confirmed":
      return "Todavía no confirmaste tu correo. Revisá tu bandeja de entrada."
    case "signup_disabled":
      return "El registro de cuentas nuevas está desactivado."
    case "over_request_rate_limit":
    case "over_email_send_rate_limit":
      return "Hiciste muchos intentos. Esperá un momento y probá de nuevo."
    case "validation_failed":
      return "Revisá que el correo tenga un formato válido."
    default:
      return error.status === 0 || error.status === undefined
        ? "No pudimos conectarnos con el servidor. Revisá tu conexión."
        : "No pudimos completar la operación. Probá de nuevo."
  }
}

function TextField({
  label,
  type = "text",
  value,
  onChange,
  autoComplete,
  help,
  minLength,
}: {
  label: string
  type?: string
  value: string
  onChange: (value: string) => void
  autoComplete: string
  help?: string
  minLength?: number
}) {
  return (
    <label className="form-field">
      <span>
        {label} <b>*</b>
      </span>
      <input
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        autoComplete={autoComplete}
        minLength={minLength}
        required
      />
      {help && <small>{help}</small>}
    </label>
  )
}

export default function Login() {
  const [mode, setMode] = useState<Mode>("login")
  const [fullName, setFullName] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const signup = mode === "signup"

  const switchMode = () => {
    setMode(signup ? "login" : "signup")
    setError(null)
    setNotice(null)
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      if (signup) {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { full_name: fullName.trim() } },
        })
        if (error) throw error
        // Con confirmación de correo activada, un correo ya registrado vuelve sin identidades.
        if (data.user && data.user.identities?.length === 0) {
          setError("Ese correo ya tiene una cuenta. Probá iniciar sesión.")
        } else if (!data.session) {
          setNotice("Te enviamos un correo para confirmar tu cuenta. Después podés iniciar sesión.")
        }
        // Si hubo sesión, useSession lleva a la app solo.
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
        if (error) throw error
      }
    } catch (e) {
      setError(describeError(e as { code?: string; message: string; status?: number }))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="login-page">
      <form className="form-card login-card" onSubmit={submit}>
        <span className="login-brand">Arandú</span>
        <div>
          <h1>{signup ? "Creá tu cuenta" : "Iniciá sesión"}</h1>
          <p className="lead">
            {signup
              ? "Registrate con tu correo para empezar a cursar."
              : "Ingresá con tu cuenta para retomar tus cursos."}
          </p>
        </div>

        {!authConfigured && (
          <div className="status-message error" role="alert">
            Falta configurar VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY (ver .env.example).
          </div>
        )}

        {signup && (
          <TextField
            label="Nombre y apellido"
            value={fullName}
            onChange={setFullName}
            autoComplete="name"
          />
        )}
        <TextField
          label="Correo"
          type="email"
          value={email}
          onChange={setEmail}
          autoComplete="email"
        />
        <TextField
          label="Contraseña"
          type="password"
          value={password}
          onChange={setPassword}
          autoComplete={signup ? "new-password" : "current-password"}
          minLength={signup ? 8 : undefined}
          help={signup ? "Mínimo 8 caracteres." : undefined}
        />

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {notice && (
          <div className="status-message success" role="status">
            {notice}
          </div>
        )}

        <button className="btn btn-coral login-submit" type="submit" disabled={busy || !authConfigured}>
          {busy ? "Un momento…" : signup ? "Crear cuenta" : "Iniciar sesión"}
        </button>
        <button className="login-switch" type="button" onClick={switchMode}>
          {signup ? "¿Ya tenés cuenta? Iniciá sesión" : "¿No tenés cuenta? Registrate"}
        </button>
      </form>
    </div>
  )
}
