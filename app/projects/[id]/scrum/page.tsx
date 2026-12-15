import AecPhaseScrumWorkspace from '@/components/scrum/AecPhaseScrumWorkspace';

interface ProjectScrumPageProps {
  params: Promise<{ id: string }>;
}

export default async function ProjectScrumPage({ params }: ProjectScrumPageProps) {
  const { id } = await params;
  const projectId = decodeURIComponent(id);

  return <AecPhaseScrumWorkspace projectId={projectId} routeVariant="scrum" />;
}
