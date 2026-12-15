import { defineRouteConfig } from "@medusajs/admin-sdk"
import { XMark } from "@medusajs/icons"
import { Badge, Button, Container, Heading, IconButton, Input, Text, toast } from "@medusajs/ui"
import { useEffect, useMemo, useState, type ReactNode } from "react"
import { Link } from "react-router-dom"
import { sdk } from "../../../lib/sdk"

/**
 * «Email ειδοποιήσεων» — who at the farm receives the email for each new shop
 * order, activity/workshop booking and enquiry form. A list saved here
 * replaces the server's setting for that email; with no list here the server's
 * setting applies, as before (src/lib/notification-recipients.ts).
 */

type Kind = "orders" | "bookings" | "forms"
type Lists = Record<Kind, string[]>
type Settings = {
  lists: Lists
  updated_at: string | null
  site: { orders: string[]; forms: string[]; reported_at: string } | null
  server_bookings: string[]
}
type ListState = { custom: boolean; addresses: string[] }

const KINDS: { kind: Kind; title: string; description: string }[] = [
  { kind: "orders", title: "Νέες παραγγελίες", description: "Το email με τα στοιχεία κάθε νέας παραγγελίας του e-shop." },
  {
    kind: "bookings",
    title: "Κρατήσεις",
    description: "Το email για κάθε επιβεβαιωμένη κράτηση δραστηριότητας ή εργαστηρίου.",
  },
  {
    kind: "forms",
    title: "Φόρμες επικοινωνίας",
    description: "Η φόρμα επικοινωνίας, οι αιτήσεις για σχολεία και εργαστήρια, η Μελισσοθεραπεία.",
  },
]

const EMAIL = /^[^\s@,;<>"']+@[^\s@,;<>"']+\.[^\s@,;<>"']{2,}$/
const errorText = (e: unknown) => (e instanceof Error ? e.message : "Κάτι πήγε στραβά.")
const dateTime = (iso: string) =>
  new Date(iso).toLocaleString("el-GR", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Nicosia" })

/** The server's own list for an email, or null when the site has not told us yet. */
function serverList(s: Settings, kind: Kind): string[] | null {
  if (kind === "bookings") return s.server_bookings
  return s.site ? s.site[kind] : null
}

function initialState(s: Settings): Record<Kind, ListState> {
  const state = {} as Record<Kind, ListState>
  for (const { kind } of KINDS) {
    const custom = s.lists[kind].length > 0
    state[kind] = { custom, addresses: custom ? s.lists[kind] : serverList(s, kind) ?? [] }
  }
  return state
}

const Section = ({ title, description, children }: { title: string; description: string; children: ReactNode }) => (
  <div className="grid grid-cols-1 gap-6 px-6 py-6 lg:grid-cols-3">
    <div>
      <Heading level="h2">{title}</Heading>
      <Text size="small" className="text-ui-fg-subtle mt-1">
        {description}
      </Text>
    </div>
    <div className="flex flex-col gap-y-3 lg:col-span-2">{children}</div>
  </div>
)

const RecipientList = ({
  state,
  server,
  onChange,
}: {
  state: ListState
  server: string[] | null
  onChange: (next: ListState) => void
}) => {
  const [draft, setDraft] = useState("")

  const add = () => {
    const address = draft.trim().toLowerCase()
    if (!address) return
    if (!EMAIL.test(address)) return toast.error(`Μη έγκυρη διεύθυνση email: ${address}`)
    if (state.addresses.includes(address)) return toast.error("Η διεύθυνση υπάρχει ήδη στη λίστα.")
    onChange({ custom: true, addresses: [...state.addresses, address] })
    setDraft("")
  }
  const remove = (address: string) =>
    onChange({ custom: true, addresses: state.addresses.filter((a) => a !== address) })

  return (
    <>
      <div>
        {state.custom ? (
          <Badge color="green" size="small">
            Ορίστηκε σε αυτή τη σελίδα
          </Badge>
        ) : (
          <Badge color="grey" size="small">
            Ρύθμιση του server
          </Badge>
        )}
      </div>

      {state.addresses.length ? (
        <ul className="flex flex-col divide-y rounded-md border">
          {state.addresses.map((address) => (
            <li key={address} className="flex items-center justify-between gap-x-3 px-3 py-2">
              <Text size="small">{address}</Text>
              <IconButton size="small" variant="transparent" onClick={() => remove(address)} aria-label={`Αφαίρεση ${address}`}>
                <XMark />
              </IconButton>
            </li>
          ))}
        </ul>
      ) : state.custom ? (
        <Text size="small" className="text-ui-fg-subtle">
          Καμία διεύθυνση — με κενή λίστα θα ισχύει η ρύθμιση του server.
        </Text>
      ) : (
        <Text size="small" className="text-ui-fg-subtle">
          Δεν γνωρίζουμε ακόμα τη λίστα του server (δείτε το μήνυμα πιο πάνω).
        </Text>
      )}

      <div className="flex gap-x-2 [&>*:first-child]:flex-1">
        <Input
          type="email"
          placeholder="π.χ. office@orosmaxaira.com"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault()
              add()
            }
          }}
        />
        <Button variant="secondary" onClick={add}>
          Προσθήκη
        </Button>
      </div>

      {state.custom && server ? (
        <div>
          <Button size="small" variant="transparent" onClick={() => onChange({ custom: false, addresses: server })}>
            Επαναφορά στη ρύθμιση του server
          </Button>
        </div>
      ) : null}
    </>
  )
}

const NotificationSettingsPage = () => {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [state, setState] = useState<Record<Kind, ListState> | null>(null)
  const [saving, setSaving] = useState(false)

  const apply = (s: Settings) => {
    setSettings(s)
    setState(initialState(s))
  }

  useEffect(() => {
    sdk.client
      .fetch<{ settings: Settings }>("/admin/notification-settings", { method: "GET" })
      .then((r) => apply(r.settings))
      .catch((e) => toast.error(errorText(e)))
  }, [])

  const dirty = useMemo(
    () => !!settings && !!state && JSON.stringify(state) !== JSON.stringify(initialState(settings)),
    [settings, state]
  )

  if (!settings || !state) {
    return (
      <Container className="p-0">
        <div className="text-ui-fg-subtle px-6 py-8">Φόρτωση…</div>
      </Container>
    )
  }

  const save = async () => {
    setSaving(true)
    try {
      const body = Object.fromEntries(
        KINDS.map(({ kind }) => [kind, state[kind].custom ? state[kind].addresses : []])
      ) as Lists
      const r = await sdk.client.fetch<{ settings: Settings }>("/admin/notification-settings", {
        method: "POST",
        body,
      })
      apply(r.settings)
      toast.success("Οι παραλήπτες αποθηκεύτηκαν.")
    } catch (e) {
      toast.error(errorText(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Container className="divide-y p-0">
      <div className="flex flex-wrap items-start justify-between gap-4 px-6 py-4">
        <div>
          <Heading>Email ειδοποιήσεων</Heading>
          <Text size="small" className="text-ui-fg-subtle mt-1">
            Ποιοι λαμβάνουν email για κάθε νέα παραγγελία, κράτηση και φόρμα του site. Οι αλλαγές ισχύουν αμέσως μετά
            την αποθήκευση.
          </Text>
        </div>
        <div className="flex items-center gap-x-2">
          {dirty ? (
            <Button variant="secondary" onClick={() => apply(settings)} disabled={saving}>
              Ακύρωση
            </Button>
          ) : null}
          <Button onClick={save} isLoading={saving} disabled={!dirty}>
            Αποθήκευση
          </Button>
        </div>
      </div>

      {settings.site ? null : (
        <div className="bg-ui-tag-orange-bg px-6 py-4">
          <Text size="small" weight="plus">
            Το site δεν έχει συνδεθεί ακόμα με αυτή τη σελίδα.
          </Text>
          <Text size="small" className="mt-1">
            Γι' αυτό δεν φαίνεται ποιοι λαμβάνουν σήμερα τις παραγγελίες και τις φόρμες. Αν ορίσετε λίστα εδώ,
            αντικαθιστά τη λίστα του server — γράψτε όλες τις διευθύνσεις, όχι μόνο τη νέα. Αν το μήνυμα παραμένει
            και μετά από μια νέα παραγγελία, το site δεν διαβάζει αυτές τις ρυθμίσεις (ζητήστε έλεγχο του
            MEDUSA_SECRET_API_KEY στον server).
          </Text>
        </div>
      )}

      {KINDS.map(({ kind, title, description }) => (
        <Section key={kind} title={title} description={description}>
          <RecipientList
            state={state[kind]}
            server={serverList(settings, kind)}
            onChange={(next) => setState({ ...state, [kind]: next })}
          />
        </Section>
      ))}

      <div className="flex flex-col gap-y-1 px-6 py-4">
        <Text size="small" className="text-ui-fg-subtle">
          Αντίγραφα τιμολογίων: <Link to="/invoices" className="text-ui-fg-interactive">Τιμολόγια</Link> → Ρυθμίσεις →
          «Αντίγραφο σε».
        </Text>
        <Text size="xsmall" className="text-ui-fg-muted">
          {settings.updated_at ? `Τελευταία αλλαγή: ${dateTime(settings.updated_at)}. ` : ""}
          {settings.site ? `Το site συνδέθηκε τελευταία: ${dateTime(settings.site.reported_at)}.` : ""}
        </Text>
      </div>
    </Container>
  )
}

export const config = defineRouteConfig({
  label: "Email ειδοποιήσεων",
})

export default NotificationSettingsPage
