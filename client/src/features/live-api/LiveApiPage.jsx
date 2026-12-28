import { BaselineComparison } from "./components/BaselineComparison";
import { BaselinePanel } from "./components/BaselinePanel";
import { ContractValidator } from "./components/ContractValidator";
import { LiveApiHeader } from "./components/LiveApiHeader";
import { RequestComposer } from "./components/RequestComposer";
import { ResponseEmptyState } from "./components/ResponseEmptyState";
import { ResponseViewer } from "./components/ResponseViewer";
import { SavedContracts } from "./components/SavedContracts";
import { useLiveApi } from "./hooks/useLiveApi";

export function LiveApiPage({
  database,
  setStorage,
  setHistory,
  initialEndpointSelection = null,
  onConsumeEndpointSelection,
}) {
  const {
    url,
    endpointName,
    urlMatches,
    setEndpointName,
    loading,
    resp,
    liveError,
    liveBaseline,
    comparison,
    comparisonContext,
    comparing,
    jsonCollapsed,
    setJsonCollapsed,
    headersOpen,
    setHeadersOpen,
    copied,
    saving,
    savingMode,
    contracts,
    contractsLoading,
    contractsError,
    baselineFeedback,
    sameSelectedUrl,
    showValidator,
    setShowValidator,
    validationResult,
    setValidationResult,
    validating,
    generatingSchema,
    validationError,
    savingRules,
    rulesSaved,
    localRules,
    clearRules,
    handleUrlChange,
    send,
    saveAsBaseline,
    compareWithBaseline,
    loadContract,
    copyBody,
    generateSchemaFromResp,
    runValidation,
    saveRulesToContract,
    updateRule,
    versionHistoryOpen,
    baselineVersions,
    baselineVersionsTotal,
    versionsLoading,
    versionsError,
    selectedVersionDetail,
    versionDetailLoading,
    versionDetailError,
    toggleVersionHistory,
    inspectBaselineVersion,
    closeVersionDetail,
  } = useLiveApi({
    database,
    setStorage,
    setHistory,
    initialEndpointSelection,
    onConsumeEndpointSelection,
  });

  return (
    <div className="space-y-7">
      <LiveApiHeader database={database} />

      <SavedContracts
        contracts={contracts}
        contractsLoading={contractsLoading}
        contractsError={contractsError}
        liveBaseline={liveBaseline}
        onLoad={loadContract}
      />

      <RequestComposer
        endpointName={endpointName}
        onEndpointNameChange={setEndpointName}
        url={url}
        onUrlChange={handleUrlChange}
        selectedEndpoint={liveBaseline}
        urlMatches={urlMatches}
        onSelectEndpoint={loadContract}
        loading={loading}
        liveError={liveError}
        hasResponse={Boolean(resp)}
        onSend={send}
      />

      {/* Response & Baseline Workspace: ~67% Response | ~33% Baseline on Desktop */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        <div className="min-w-0 lg:col-span-8">
          {resp ? (
            <ResponseViewer
              resp={resp}
              jsonCollapsed={jsonCollapsed}
              onToggleCollapse={() => setJsonCollapsed((v) => !v)}
              copied={copied}
              onCopy={copyBody}
              headersOpen={headersOpen}
              onSelectTab={setHeadersOpen}
            />
          ) : (
            <ResponseEmptyState loading={loading} url={url} />
          )}
        </div>

        <div className="min-w-0 lg:col-span-4">
          <BaselinePanel
            resp={resp}
            liveBaseline={liveBaseline}
            sameSelectedUrl={sameSelectedUrl}
            saving={saving}
            savingMode={savingMode}
            comparing={comparing}
            loading={loading}
            baselineFeedback={baselineFeedback}
            rulesCount={Array.isArray(localRules) ? localRules.length : 0}
            versionHistoryOpen={versionHistoryOpen}
            baselineVersions={baselineVersions}
            baselineVersionsTotal={baselineVersionsTotal}
            versionsLoading={versionsLoading}
            versionsError={versionsError}
            selectedVersionDetail={selectedVersionDetail}
            versionDetailLoading={versionDetailLoading}
            versionDetailError={versionDetailError}
            onToggleVersionHistory={toggleVersionHistory}
            onInspectVersion={inspectBaselineVersion}
            onCloseVersionDetail={closeVersionDetail}
            onSaveBaseline={saveAsBaseline}
            onFetchAgain={send}
            onCompareBaseline={compareWithBaseline}
          />
        </div>
      </div>

      <BaselineComparison
        comparison={comparison}
        comparisonContext={comparisonContext}
      />

      {/* Contract Validation: dedicated full-width section */}
      {resp?.isStructuredJson && (
        <section aria-label="Contract validation" className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3 border-t border-[var(--rr-border)] pt-6">
            <div>
              <p className="font-mono text-[12px] font-semibold uppercase tracking-[0.08em] text-[#4E5751]">
                05 / CONTRACT VALIDATION
              </p>
              <h2 className="mt-1 text-[17px] font-semibold leading-[1.35] text-[var(--rr-graphite)] sm:text-[18px]">
                Contract Validation
              </h2>
            </div>

            <button
              type="button"
              onClick={() => setShowValidator((v) => !v)}
              aria-expanded={showValidator}
              className="inline-flex min-h-[38px] items-center rounded-[4px] border border-[#BFC2B6] bg-[var(--rr-surface)] px-3.5 py-1.5 text-[13px] font-semibold text-[var(--rr-graphite)] transition hover:border-[var(--rr-graphite)] hover:bg-[var(--rr-sunken)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rr-graphite)]"
            >
              {showValidator ? "Hide Validator" : "Show Validator"}
            </button>
          </div>

          {showValidator && (() => {
            const isAtlasSaveTarget = Boolean(
              sameSelectedUrl &&
                liveBaseline?.contractId &&
                database === "Database Connected",
            );
            const isLocalSaveTarget = Boolean(
              sameSelectedUrl &&
                !liveBaseline?.contractId &&
                liveBaseline?.id?.startsWith("local-"),
            );
            const canPersistRules = isAtlasSaveTarget || isLocalSaveTarget;
            const atlasContractOffline = Boolean(
              sameSelectedUrl &&
                liveBaseline?.contractId &&
                database !== "Database Connected",
            );
            return (
              <ContractValidator
                localRules={localRules}
                updateRule={updateRule}
                onClearRules={clearRules}
                validationResult={validationResult}
                validationError={validationError}
                validating={validating}
                generatingSchema={generatingSchema}
                rulesSaved={rulesSaved}
                savingRules={savingRules}
                hasContract={canPersistRules}
                canPersistRules={canPersistRules}
                atlasContractOffline={atlasContractOffline}
                database={database}
                responseStatus={resp.status}
                onGenerate={generateSchemaFromResp}
                onValidate={runValidation}
                onSaveRules={saveRulesToContract}
                onClearResult={() => setValidationResult(null)}
              />
            );
          })()}
        </section>
      )}
    </div>
  );
}
