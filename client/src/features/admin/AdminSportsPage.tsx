import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { parseRecordSchema } from '@/features/session/recordSchema';
import { AttributeSchemaEditor } from './components/AttributeSchemaEditor';
import { CollapsibleSection } from './components/CollapsibleSection';
import { SportCatalogTable } from './components/SportCatalogTable';
import { SportFieldsForm } from './components/SportFieldsForm';
import { SportStatisticsSwitch } from './components/SportStatisticsSwitch';
import { StatisticsOffConfirmDialog } from './components/StatisticsOffConfirmDialog';
import { useAdminOutletContext } from './useAdminOutletContext';
import { useAdminSportCatalog } from './useAdminSportCatalog';
import { useReplaceResultSchema } from './useReplaceResultSchema';
import { useReplaceSessionAttributeSchema } from './useReplaceSessionAttributeSchema';
import { useReplaceSportAttributeSchema } from './useReplaceSportAttributeSchema';
import { hasScoreboardColumns } from './resultSchemaColumns';
import { useResultSchemaAdmin, type ResultSchemaDocument } from './useResultSchemaAdmin';
import { useSessionAttributeSchemaAdmin } from './useSessionAttributeSchemaAdmin';
import { useSportAttributeSchema } from './useSportAttributeSchema';
import { useUpdateSport } from './useUpdateSport';

/** Shown in the empty textarea of a sport that has no record schema: nothing is stored, so there is no example to mistake for data. */
const RESULT_SCHEMA_PLACEHOLDER =
  'No record schema is stored for this sport, so its session detail shows no Results section. Paste the schema document (JSON) here and save. Format: documentation/md/RECORD_SCHEMA_CONTRACT.md';

/** Says when the app cannot read the document, so the Results section would stay hidden for this sport. */
function recordSchemaHint(document: unknown): string | null {
  return parseRecordSchema(document) === null
    ? 'The app cannot read this as a record schema (version 1, record type COMPETITIVE, playersPerSide, score slots), so the Results section stays hidden for this sport until it is fixed. You can still save.'
    : null;
}

/**
 * ADMIN-2: sport master-detail admin screen.
 *
 * Routed at both `/admin/sports` and `/admin/sports/:sportId` — one component, selection read
 * from the URL via `useParams`. Same shape `/posts/:postId` → `HomeFeedPage` already uses
 * (FEED-12): the table stays mounted while the detail panel gets deep-linking and browser
 * back/forward, which page-local selection state would not.
 *
 * ADMIN-5: the detail panel's three parts (sport fields, profile attribute schema, session
 * attribute schema) are each a collapsible section, and both schema editors are the same
 * generic `AttributeSchemaEditor` mounted with different props.
 */
export function AdminSportsPage() {
  const { sportId } = useParams();
  const navigate = useNavigate();

  const { data: sports, isLoading, isError } = useAdminSportCatalog();

  const selectedSportId = sportId === undefined ? undefined : Number(sportId);
  const selectedSport = sports.find((sport) => sport.id === selectedSportId);

  // No inactive-sport special case here any more: A11 (shipped with this ticket) added the
  // admin-only schema read that resolves regardless of active state, so a deactivated sport's
  // schema loads and edits like any other. Before it, A9's member-facing GET 404'd for one while
  // its PUT accepted one, and this page had to skip the request and explain itself. A17's
  // session-schema admin read (ADMIN-5) has the same admin-twin shape.
  const schemaQuery = useSportAttributeSchema(selectedSportId);
  const sessionSchemaQuery = useSessionAttributeSchemaAdmin(selectedSportId);
  const updateSport = useUpdateSport(selectedSportId);
  // SPORT-19: its own instance, so the switch's pending and error state never shows on the fields form.
  const statisticsUpdate = useUpdateSport(selectedSportId);
  const [isStatisticsOffDialogOpen, setIsStatisticsOffDialogOpen] = useState(false);
  const replaceSchema = useReplaceSportAttributeSchema(selectedSportId);
  const replaceSessionSchema = useReplaceSessionAttributeSchema(selectedSportId);
  const resultSchemaQuery = useResultSchemaAdmin(selectedSportId);
  const replaceResultSchema = useReplaceResultSchema(selectedSportId);

  const selectSport = (id: number) => {
    updateSport.reset();
    statisticsUpdate.reset();
    setIsStatisticsOffDialogOpen(false);
    replaceSchema.reset();
    replaceSessionSchema.reset();
    replaceResultSchema.reset();
    navigate(`/admin/sports/${id}`);
  };

  // SPORT-19: on is saved at once; off waits for the confirmation. The dialog closes when the call settles, so a
  // failure shows under the switch (which keeps the saved state) rather than behind the dialog.
  const requestStatisticsChange = (next: boolean) => {
    if (next) statisticsUpdate.updateSport({ statisticsEnabled: true });
    else setIsStatisticsOffDialogOpen(true);
  };
  const confirmStatisticsOff = () => {
    statisticsUpdate.updateSport(
      { statisticsEnabled: false },
      { onSettled: () => setIsStatisticsOffDialogOpen(false) },
    );
  };

  // ADMIN-4: the sections are independently dirty and each owns its own draft, so
  // this page is the lowest point that knows about all of them. Tracked as separate
  // flags rather than one so one section clearing itself can't mask another still being dirty.
  const { setHasUnsavedChanges } = useAdminOutletContext();
  const [areFieldsDirty, setAreFieldsDirty] = useState(false);
  const [isSchemaDirty, setIsSchemaDirty] = useState(false);
  const [isSessionSchemaDirty, setIsSessionSchemaDirty] = useState(false);
  const [isResultSchemaDirty, setIsResultSchemaDirty] = useState(false);

  // Stable identities — these are effect dependencies inside the children.
  const reportFieldsDirty = useCallback((dirty: boolean) => setAreFieldsDirty(dirty), []);
  const reportSchemaDirty = useCallback((dirty: boolean) => setIsSchemaDirty(dirty), []);
  const reportSessionSchemaDirty = useCallback(
    (dirty: boolean) => setIsSessionSchemaDirty(dirty),
    [],
  );
  const reportResultSchemaDirty = useCallback((dirty: boolean) => setIsResultSchemaDirty(dirty), []);

  useEffect(() => {
    setHasUnsavedChanges(areFieldsDirty || isSchemaDirty || isSessionSchemaDirty || isResultSchemaDirty);
    // Leaving this section clears the flag: AdminLayout outlives this page, so a
    // lingering `true` would keep warning on logout from a section with no forms.
    return () => setHasUnsavedChanges(false);
  }, [areFieldsDirty, isSchemaDirty, isSessionSchemaDirty, isResultSchemaDirty, setHasUnsavedChanges]);

  return (
    <section>
      <h2 className="text-lg font-semibold text-text-primary">Sports</h2>
      <p className="mt-1 text-2sm text-text-muted">
        Update an existing sport&rsquo;s fields and its per-sport attribute schemas. Creating
        and deleting sports is not available here.
      </p>

      <div className="mt-5 flex flex-col gap-6 lg:flex-row lg:items-start">
        <div className="min-w-0 lg:flex-1">
          {isLoading ? <p className="text-2sm text-text-muted">Loading sports…</p> : null}
          {isError ? (
            <p role="alert" className="text-2sm text-text-danger">
              Could not load the sport catalogue.
            </p>
          ) : null}
          {!isLoading && !isError ? (
            <SportCatalogTable
              sports={sports}
              selectedSportId={selectedSportId}
              onSelect={selectSport}
            />
          ) : null}
        </div>

        <div className="w-full lg:w-96 lg:shrink-0">
          {selectedSport ? (
            <div className="rounded-xl border-hairline border-border bg-surface-2 p-4">
              <h3 className="sr-only">Detail for {selectedSport.name}</h3>

              <CollapsibleSection title="Sport fields">
                <SportFieldsForm
                  // Remount on sport change so the draft re-seeds even if the previous sport
                  // shared field values with this one.
                  key={selectedSport.id}
                  sport={selectedSport}
                  onSave={updateSport.updateSport}
                  isSaving={updateSport.isPending}
                  errorMessage={updateSport.errorMessage}
                  isSaved={updateSport.isSuccess}
                  onDirtyChange={reportFieldsDirty}
                />
              </CollapsibleSection>

              <CollapsibleSection title="Profile attributes">
                <AttributeSchemaEditor
                  key={`schema-${selectedSport.id}`}
                  schema={schemaQuery.data}
                  onSave={replaceSchema.replaceSchema}
                  isLoading={schemaQuery.isLoading}
                  isSaving={replaceSchema.isPending}
                  errorMessage={
                    schemaQuery.isError
                      ? 'Could not load this sport’s attribute schema.'
                      : replaceSchema.errorMessage
                  }
                  isSaved={replaceSchema.isSuccess}
                  onDirtyChange={reportSchemaDirty}
                  viewerTitle="Profile attributes"
                />
              </CollapsibleSection>

              <CollapsibleSection title="Session attributes">
                <AttributeSchemaEditor
                  key={`session-schema-${selectedSport.id}`}
                  schema={sessionSchemaQuery.data}
                  onSave={replaceSessionSchema.replaceSchema}
                  isLoading={sessionSchemaQuery.isLoading}
                  isSaving={replaceSessionSchema.isPending}
                  errorMessage={
                    sessionSchemaQuery.isError
                      ? 'Could not load this sport’s session attribute schema.'
                      : replaceSessionSchema.errorMessage
                  }
                  isSaved={replaceSessionSchema.isSuccess}
                  onDirtyChange={reportSessionSchemaDirty}
                  fieldId="session-attribute-schema"
                  fieldLabel="Session schema document (JSON)"
                  saveLabel="Save session attributes"
                  viewerTitle="Session attributes"
                />
              </CollapsibleSection>

              {/* SPORT-18: what one logged result is for this sport (documentation/md/RECORD_SCHEMA_CONTRACT.md). */}
              <CollapsibleSection title="Record schema">
                <SportStatisticsSwitch
                  enabled={selectedSport.statisticsEnabled === true}
                  isSaving={statisticsUpdate.isPending}
                  errorMessage={statisticsUpdate.errorMessage}
                  showNoColumnsNote={
                    selectedSport.statisticsEnabled === true &&
                    !resultSchemaQuery.isLoading &&
                    !resultSchemaQuery.isError &&
                    !hasScoreboardColumns(resultSchemaQuery.data)
                  }
                  onRequestChange={requestStatisticsChange}
                />
                <AttributeSchemaEditor<ResultSchemaDocument>
                  key={`result-schema-${selectedSport.id}`}
                  schema={resultSchemaQuery.data}
                  onSave={replaceResultSchema.replaceSchema}
                  isLoading={resultSchemaQuery.isLoading}
                  isSaving={replaceResultSchema.isPending}
                  errorMessage={
                    resultSchemaQuery.isError
                      ? 'Could not load this sport’s record schema.'
                      : replaceResultSchema.errorMessage
                  }
                  isSaved={replaceResultSchema.isSuccess}
                  onDirtyChange={reportResultSchemaDirty}
                  documentHint={recordSchemaHint}
                  blankWhenEmpty
                  placeholder={RESULT_SCHEMA_PLACEHOLDER}
                  fieldId="result-schema"
                  fieldLabel="Record schema document (JSON)"
                  saveLabel="Save record schema"
                  viewerTitle="Record schema"
                />
              </CollapsibleSection>

              <StatisticsOffConfirmDialog
                isOpen={isStatisticsOffDialogOpen}
                onClose={() => setIsStatisticsOffDialogOpen(false)}
                onConfirm={confirmStatisticsOff}
                isSubmitting={statisticsUpdate.isPending}
                sportName={selectedSport.name}
              />
            </div>
          ) : (
            <p className="text-2sm text-text-muted">
              Select a sport to edit its fields and attribute schemas.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
