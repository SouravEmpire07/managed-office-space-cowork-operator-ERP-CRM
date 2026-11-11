import ImportWizard from '@/components/operator/ImportWizard';
import { PageHead } from '@/components/operator/Page';
import { loadWorkspace } from '@/lib/operator/server';

export const dynamic = 'force-dynamic';

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function ImportPage({ searchParams }: Props) {
  const ws = await loadWorkspace(searchParams);
  if (!ws) return null;
  return (
    <div className="op-page">
      <PageHead title="Excel import" sub="Upload an operator's client sheet. Every row is checked and shown with its Excel row number before anything is saved." />
      {ws.canEdit
        ? <ImportWizard snapshot={ws.snapshot} companyId={ws.company.id} />
        : <p className="op-empty">Only the company owner can import a file.</p>}
    </div>
  );
}
