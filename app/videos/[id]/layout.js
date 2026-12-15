import ProjectBar from "../../../components/ProjectBar";

export default function Layout({ children }) {
  return (
    <>
      <ProjectBar kind="video" />
      {children}
    </>
  );
}
