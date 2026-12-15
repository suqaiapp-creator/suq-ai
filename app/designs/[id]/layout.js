import ProjectBar from "../../../components/ProjectBar";

export default function Layout({ children }) {
  return (
    <>
      <style>{".topbar{display:none !important}"}</style>
      <ProjectBar kind="image" />
      {children}
    </>
  );
}
