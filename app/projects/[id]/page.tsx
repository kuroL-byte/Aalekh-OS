import AecPhaseScrumWorkspace from '@/components/scrum/AecPhaseScrumWorkspace';

interface ProjectDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function ProjectDetailPage({ params }: ProjectDetailPageProps) {
  const { id } = await params;
  const projectId = decodeURIComponent(id);

  return <AecPhaseScrumWorkspace projectId={projectId} routeVariant="overview" />;
}
