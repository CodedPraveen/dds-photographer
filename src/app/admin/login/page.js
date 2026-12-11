import { LoginForm } from "@/features/admin/components/LoginForm";

// export const metadata = { title: "Admin sign in · DDS Photographer" };
export const metadata = {
  title: "Admin Login | DDS Photographer",
  robots: {
    index: false,
    follow: false,
  },
};
export default function LoginPage() {
  return <LoginForm />;
}
