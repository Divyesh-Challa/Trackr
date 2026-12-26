import type { Metadata } from "next";
import AuthShell from "../AuthShell";
import AuthScreen from "@/components/auth/AuthScreen";

export const metadata: Metadata = { title: "Create your account" };
export const revalidate = 300;

export default function SignupPage() {
  return (
    <AuthShell>
      <AuthScreen mode="signup" />
    </AuthShell>
  );
}
