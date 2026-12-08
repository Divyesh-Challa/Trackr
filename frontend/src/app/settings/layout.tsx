import SettingsNav from "./SettingsNav";

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="md:grid md:grid-cols-[15rem_minmax(0,1fr)] md:gap-10">
      <SettingsNav />
      <div className="max-w-2xl">{children}</div>
    </div>
  );
}
