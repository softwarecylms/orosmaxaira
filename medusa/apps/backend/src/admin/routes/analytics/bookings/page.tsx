import { defineRouteConfig } from "@medusajs/admin-sdk"
import { Badge, Container, Label, Select, Text } from "@medusajs/ui"
import { DataTable, type Column } from "../../../components/analytics/data-table"
import {
  ChartCard,
  KpiTiles,
  Loading,
  ReportHeader,
  useReportPage,
  useSelectedMetric,
  type ReportPage,
} from "../../../components/analytics/report"
import { csvDateTime, formatDate, formatDateTime, money, number, type BookingRow } from "../../../lib/analytics"

const KPIS = ["booking_revenue", "bookings", "people", "avg_booking_value", "adults", "children", "cancellations"]

const KIND_LABEL: Record<string, string> = { activity: "Δραστηριότητα", workshop: "Εργαστήρι" }

type ProgrammeRow = {
  id: string
  programme_id: string | null
  kind: "activity" | "workshop" | null
  title: string
  bookings: number
  people: number
  adults: number
  children: number
  infants: number
  booking_revenue: number
  avg_booking_value: number
  cancellations: number
}

const programmeColumns = (select: (id: string) => void): Column<ProgrammeRow>[] => [
  {
    key: "title",
    label: "Δραστηριότητα",
    value: (r) => r.title,
    render: (r) =>
      r.programme_id ? (
        <button type="button" className="text-ui-fg-interactive text-left hover:underline" onClick={() => select(r.programme_id!)}>
          {r.title}
        </button>
      ) : (
        <span className="text-ui-fg-subtle">{r.title}</span>
      ),
  },
  { key: "kind", label: "Είδος", value: (r) => (r.kind ? KIND_LABEL[r.kind] : "—") },
  { key: "bookings", label: "Κρατήσεις", align: "right", value: (r) => r.bookings, render: (r) => number(r.bookings) },
  { key: "people", label: "Άτομα", align: "right", value: (r) => r.people, render: (r) => number(r.people) },
  { key: "adults", label: "Ενήλικες", align: "right", value: (r) => r.adults, render: (r) => number(r.adults) },
  { key: "children", label: "Παιδιά", align: "right", value: (r) => r.children, render: (r) => number(r.children) },
  { key: "booking_revenue", label: "Τζίρος", align: "right", value: (r) => r.booking_revenue, render: (r) => money(r.booking_revenue) },
  {
    key: "avg_booking_value",
    label: "Μέση αξία",
    align: "right",
    value: (r) => r.avg_booking_value,
    render: (r) => money(r.avg_booking_value),
  },
  { key: "cancellations", label: "Ακυρώσεις", align: "right", value: (r) => r.cancellations, render: (r) => number(r.cancellations) },
]

const visit = (r: BookingRow) => (r.visit_date ? `${formatDate(r.visit_date)}${r.visit_time ? `, ${r.visit_time}` : ""}` : "—")

const BOOKING_COLUMNS: Column<BookingRow>[] = [
  {
    key: "created_at",
    label: "Κράτηση",
    value: (r) => r.created_at,
    render: (r) => <span className="whitespace-nowrap">{formatDateTime(r.created_at)}</span>,
    csv: (r) => csvDateTime(r.created_at),
  },
  {
    key: "reference",
    label: "Κωδικός",
    value: (r) => r.reference,
    render: (r) => <span className="whitespace-nowrap font-mono text-xs">{r.reference}</span>,
  },
  {
    key: "visit",
    label: "Επίσκεψη",
    value: (r) => (r.visit_date ? `${r.visit_date} ${r.visit_time ?? ""}`.trim() : null),
    render: (r) => <span className="whitespace-nowrap">{visit(r)}</span>,
  },
  {
    key: "programme",
    label: "Δραστηριότητα",
    value: (r) => (r.combo_label ? `${r.programme} — ${r.combo_label}` : r.programme),
    render: (r) => (
      <div>
        <div>{r.programme}</div>
        {r.combo_label ? <div className="text-ui-fg-subtle text-xs">{r.combo_label}</div> : null}
      </div>
    ),
  },
  {
    key: "customer",
    label: "Πελάτης",
    value: (r) => r.customer,
    render: (r) => (
      <div>
        <div>{r.customer}</div>
        <div className="text-ui-fg-subtle text-xs">{[r.email, r.phone].filter(Boolean).join(" · ")}</div>
      </div>
    ),
    csv: (r) => r.customer,
  },
  { key: "email", label: "Email", value: (r) => r.email, csvOnly: true },
  { key: "phone", label: "Τηλέφωνο", value: (r) => r.phone, csvOnly: true },
  { key: "adults", label: "Ενήλικες", value: (r) => r.adults, csvOnly: true },
  { key: "children", label: "Παιδιά", value: (r) => r.children, csvOnly: true },
  { key: "infants", label: "Βρέφη", value: (r) => r.infants, csvOnly: true },
  {
    key: "people",
    label: "Άτομα",
    align: "right",
    value: (r) => r.people,
    render: (r) => (
      <span title={`Ενήλικες ${r.adults} · Παιδιά ${r.children} · Βρέφη ${r.infants}`}>{number(r.people)}</span>
    ),
  },
  { key: "amount", label: "Ποσό", align: "right", value: (r) => r.amount, render: (r) => money(r.amount) },
  {
    key: "status",
    label: "Κατάσταση",
    value: (r) => (r.status === "confirmed" ? "Επιβεβαιωμένη" : "Ακυρώθηκε"),
    render: (r) =>
      r.status === "confirmed" ? (
        <Badge size="2xsmall" color="green">
          Επιβεβαιωμένη
        </Badge>
      ) : (
        <Badge size="2xsmall" color="red">
          Ακυρώθηκε
        </Badge>
      ),
  },
]

const Filters = ({ page }: { page: ReportPage }) => {
  const programmes = page.data?.programmes ?? []
  const groups: ["activity" | "workshop", string][] = [
    ["activity", "Δραστηριότητες"],
    ["workshop", "Εργαστήρια"],
  ]
  return (
    <>
      <div className="flex flex-col gap-y-1.5">
        <Label size="xsmall" weight="plus" className="text-ui-fg-subtle">
          Εμφάνιση
        </Label>
        <Select
          size="small"
          value={page.get("programme") ?? "all"}
          onValueChange={(v) => page.update({ programme: v === "all" ? null : v })}
        >
          <Select.Trigger className="w-[280px]">
            <Select.Value />
          </Select.Trigger>
          <Select.Content>
            <Select.Item value="all">Όλες οι δραστηριότητες</Select.Item>
            {groups.map(([kind, label]) =>
              programmes.some((p) => p.kind === kind) ? (
                <Select.Group key={kind}>
                  <Select.Label>{label}</Select.Label>
                  {programmes
                    .filter((p) => p.kind === kind)
                    .map((p) => (
                      <Select.Item key={p.id} value={p.id}>
                        {p.title}
                      </Select.Item>
                    ))}
                </Select.Group>
              ) : null
            )}
          </Select.Content>
        </Select>
      </div>
      <div className="flex flex-col gap-y-1.5">
        <Label size="xsmall" weight="plus" className="text-ui-fg-subtle">
          Ημερομηνία
        </Label>
        <Select
          size="small"
          value={page.get("basis") ?? "booked"}
          onValueChange={(v) => page.update({ basis: v === "booked" ? null : v })}
        >
          <Select.Trigger className="w-[220px]">
            <Select.Value />
          </Select.Trigger>
          <Select.Content>
            <Select.Item value="booked">Ημέρα κράτησης</Select.Item>
            <Select.Item value="visit">Ημέρα επίσκεψης</Select.Item>
          </Select.Content>
        </Select>
      </div>
    </>
  )
}

/**
 * Activity and workshop bookings — they are paid outside the shop's orders, so
 * no other report counts them. Data: src/lib/analytics/bookings.ts.
 */
const BookingsPage = () => {
  const page = useReportPage<ProgrammeRow>("bookings")
  const [metric, setMetric] = useSelectedMetric(page, KPIS)
  const { data, loading } = page
  const fileRange = data ? `${data.range.from}_${data.range.to}` : ""
  const totals = data?.totals.current

  return (
    <div className="flex flex-col gap-y-3">
      <ReportHeader
        page={page}
        title="Κρατήσεις"
        description="Κρατήσεις και τζίρος από δραστηριότητες και εργαστήρια. Μετρούν μόνο οι πληρωμένες· όσες ακυρώθηκαν φαίνονται χωριστά."
        filters={<Filters page={page} />}
      />
      <KpiTiles page={page} metrics={KPIS} selected={metric} onSelect={setMetric} />
      <ChartCard page={page} metrics={[metric]} />
      <Container className="p-0">
        {!data ? (
          <Loading />
        ) : (
          <DataTable
            title="Ανά δραστηριότητα"
            rows={data.rows}
            columns={programmeColumns((id) => page.update({ programme: id }))}
            rowKey={(r) => r.id}
            defaultSort={{ key: "booking_revenue", desc: true }}
            filename={`analytics-bookings-by-activity-${fileRange}.csv`}
            dimmed={loading}
            empty="Καμία κράτηση σε αυτή την περίοδο."
          />
        )}
      </Container>
      <Container className="p-0">
        {!data ? (
          <Loading />
        ) : (
          <DataTable
            title="Κρατήσεις"
            rows={data.bookings ?? []}
            columns={BOOKING_COLUMNS}
            rowKey={(r) => r.id}
            defaultSort={{ key: data.basis === "visit" ? "visit" : "created_at", desc: true }}
            searchText={(r) => `${r.reference} ${r.customer} ${r.email} ${r.phone} ${r.programme}`}
            searchPlaceholder="Αναζήτηση κωδικού, πελάτη, email…"
            filename={`analytics-bookings-${fileRange}.csv`}
            dimmed={loading}
            empty="Καμία κράτηση σε αυτή την περίοδο."
            summary={
              totals ? (
                <>
                  <Text size="small">
                    <strong>{number(totals.bookings)}</strong> κρατήσεις
                  </Text>
                  <Text size="small">
                    <strong>{number(totals.people)}</strong> άτομα
                  </Text>
                  <Text size="small">
                    <strong>{money(totals.booking_revenue)}</strong> τζίρος
                  </Text>
                </>
              ) : null
            }
          />
        )}
      </Container>
    </div>
  )
}

export const config = defineRouteConfig({
  label: "Κρατήσεις",
  rank: 7.5,
})

export default BookingsPage
