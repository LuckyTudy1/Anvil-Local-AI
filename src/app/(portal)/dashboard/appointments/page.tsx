import { AppointmentList } from "@/components/portal/appointment-list";
import { PortalHeader } from "@/components/portal/shell";
import { requireClient } from "@/lib/auth";
import { getPortalAppointments } from "@/server/portal-queries";

export default async function AppointmentsPage() {
  const session = await requireClient();
  const appointments = await getPortalAppointments(session.clientId);

  return (
    <>
      <PortalHeader
        index="02"
        title="Appointments"
        lede="Move or cancel anything yourself, up to twelve hours before. Your calendar invitation updates automatically and nothing is ever charged for changing plans."
      />
      <div className="px-6 py-10 lg:px-10">
        <AppointmentList
          appointments={appointments.map((appointment) => ({
            id: appointment.id,
            reference: appointment.reference,
            type: appointment.type,
            status: appointment.status,
            startsAt: appointment.startsAt.toISOString(),
            timezone: appointment.timezone,
            outcomeNotes: appointment.outcomeNotes,
          }))}
        />
      </div>
    </>
  );
}
