import type { Session } from "@supabase/supabase-js"
import { useEffect, useState } from "react"
import { supabase } from "./supabase"

export type SessionState =
  | { status: "loading" }
  | { status: "signedOut" }
  | { status: "signedIn"; session: Session }

/** Estado de la sesión de Supabase Auth; se actualiza al iniciar/cerrar sesión o renovar el token. */
export function useSession(): SessionState {
  const [state, setState] = useState<SessionState>({ status: "loading" })

  useEffect(() => {
    let active = true
    const toState = (session: Session | null): SessionState =>
      session ? { status: "signedIn", session } : { status: "signedOut" }

    supabase.auth.getSession().then(({ data }) => active && setState(toState(data.session)))
    const { data } = supabase.auth.onAuthStateChange((_event, session) => setState(toState(session)))
    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [])

  return state
}
