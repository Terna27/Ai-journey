import AdminGenreMediaSection from "../../components/admin/AdminGenreMediaSection";
import AdminMoodMediaSection from "../../components/admin/AdminMoodMediaSection";
import AdminBrandingPage from "./AdminBrandingPage";

function AdminBrandingWithMoodPage() {
  return (
    <>
      <AdminBrandingPage />

      <AdminMoodMediaSection />

      <AdminGenreMediaSection />
    </>
  );
}

export default AdminBrandingWithMoodPage;
