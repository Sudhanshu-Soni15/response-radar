import { PageHeader } from "../../components/ui/PageHeader";
import { ContractValidator } from "./components/ContractValidator";
import { RequestComposer } from "./components/RequestComposer";
import { ResponseViewer } from "./components/ResponseViewer";
import { SavedContracts } from "./components/SavedContracts";
import { useLiveApi } from "./hooks/useLiveApi";

export function LiveApiPage({ database, setStorage, setHistory }) {
  const {
    url,
    endpointName,
    setEndpointName,
    loading,
    resp,
    liveError,
    liveBaseline,
    comparison,
    jsonCollapsed,
    setJsonCollapsed,
    headersOpen,
    setHeadersOpen,
    copied,
    saving,
    contracts,
    sameSelectedUrl,
    showValidator,
    setShowValidator,
    validationResult,
    setValidationResult,
    validating,
    validationError,
    savingRules,
    rulesSaved,
    localRules,
    setLocalRules,
    handleUrlChange,
    send,
    saveAsBaseline,
    compareWithBaseline,
    loadContract,
    deleteContract,
    copyBody,
    generateSchemaFromResp,
    runValidation,
    saveRulesToContract,
    updateRule,
  } = useLiveApi({ database, setStorage, setHistory });

  return (
    <>
      <PageHeader
        eyebrow="LIVE API TESTING"
        title="Test and monitor API endpoints"
        text="Fetch live responses, save baselines, and detect structural drift."
      />

      <SavedContracts
        contracts={contracts}
        onLoad={loadContract}
        onDelete={deleteContract}
      />

      <RequestComposer
        endpointName={endpointName}
        onEndpointNameChange={setEndpointName}
        url={url}
        onUrlChange={handleUrlChange}
        loading={loading}
        liveError={liveError}
        onSend={send}
      />

      <ResponseViewer
        resp={resp}
        jsonCollapsed={jsonCollapsed}
        onToggleCollapse={() => setJsonCollapsed((v) => !v)}
        copied={copied}
        onCopy={copyBody}
        headersOpen={headersOpen}
        onToggleHeaders={() => setHeadersOpen((v) => !v)}
        saving={saving}
        sameSelectedUrl={sameSelectedUrl}
        onSaveBaseline={saveAsBaseline}
        onFetchAgain={send}
        liveBaseline={liveBaseline}
        onCompareBaseline={compareWithBaseline}
        comparison={comparison}
      />

      {/* ── Contract Validator ──────────────────────────────────────────── */}
      {resp?.isJson && (
        <div className="mt-8">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-bold text-[#1c3951]">Contract Validator</h2>
              <p className="mt-1 text-xs text-slate-500">
                Define rules for this endpoint and validate live responses
                against them.
              </p>
            </div>
            <button
              onClick={() => setShowValidator((v) => !v)}
              className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:border-teal-400 hover:bg-teal-50"
            >
              {showValidator ? "Hide validator" : "Open validator"}
            </button>
          </div>
          {showValidator && (
            <ContractValidator
              localRules={localRules}
              updateRule={updateRule}
              setLocalRules={setLocalRules}
              validationResult={validationResult}
              validationError={validationError}
              validating={validating}
              rulesSaved={rulesSaved}
              savingRules={savingRules}
              hasContract={Boolean(
                sameSelectedUrl && liveBaseline?.contractId,
              )}
              database={database}
              onGenerate={generateSchemaFromResp}
              onValidate={runValidation}
              onSaveRules={saveRulesToContract}
              onClearResult={() => setValidationResult(null)}
            />
          )}
        </div>
      )}
    </>
  );
}
