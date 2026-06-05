import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import Sidebar from "@/components/Sidebar";
import { DashboardShell } from "@/components/DashboardShell";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();
  if (!session) redirect("/login");

  return (
    <DashboardShell>
      <div className="flex h-screen overflow-hidden">
        <Sidebar user={session} />
        <main className="flex-1 min-h-0 overflow-hidden flex flex-col bg-slate-50 relative">
          {children}
        </main>
      </div>
    </DashboardShell>
  );
}
