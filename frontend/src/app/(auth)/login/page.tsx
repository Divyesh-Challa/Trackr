import type { Metadata } from "next";
import AuthShell from "../AuthShell";
import AuthScreen from "@/components/auth/AuthScreen";

export const metadata: Metadata = { title: "Log in" };
export const revalidate = 300;

export default function LoginPage() {
  return (
    <AuthShell>
      <AuthScreen mode="login" />
    </AuthShell>
  );
}
