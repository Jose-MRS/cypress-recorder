import React, { useState, useEffect, useRef } from 'react'
import { Plus, Trash2, Copy, Check, Download, Bookmark, X, Globe, RotateCw, Eraser, Pencil } from 'lucide-react'
import { generateCypressTextPrompt } from './utils/textGenerator'
import { getBookmarkletHref, getRecorderScript } from './utils/recorderScript'

const INITIAL_SUITE = {
  id: 'suite_default',
  title: 'Autenticação',
  baseUrl: '/login',
  scenarios: [
    { id: 'sc_1', title: 'Login correto', steps: [] },
    { id: 'sc_2', title: 'Login incorreto', steps: [] }
  ]
}

const BADGE_STYLE = {
  VISIT: 'text-cyan-400 bg-cyan-500/10 border-cyan-500/20',
  CLICK: 'text-blue-400 bg-blue-500/10 border-blue-500/20',
  TYPE: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
  SELECT: 'text-teal-400 bg-teal-500/10 border-teal-500/20',
  CHECK: 'text-teal-400 bg-teal-500/10 border-teal-500/20',
  UNCHECK: 'text-slate-400 bg-slate-500/10 border-slate-500/20',
  ASSERT_TEXT: 'text-amber-400 bg-amber-500/10 border-amber-500/20',
  ASSERT_VISIBLE: 'text-amber-400 bg-amber-500/10 border-amber-500/20',
  ASSERT_URL: 'text-purple-400 bg-purple-500/10 border-purple-500/20',
}

const BADGE_LABEL = {
  VISIT: 'VISITAR',
  CLICK: 'CLIQUE',
  TYPE: 'DIGITAR',
  SELECT: 'SELECIONAR',
  CHECK: 'MARCAR',
  UNCHECK: 'DESMARCAR',
  ASSERT_TEXT: 'VALIDAR',
  ASSERT_VISIBLE: 'VISÍVEL',
  ASSERT_URL: 'URL',
}

export default function App() {
  const [suite, setSuite] = useState(() => {
    try {
      const saved = localStorage.getItem('cypress_recorder_clean_v1')
      if (saved) return JSON.parse(saved)
    } catch {}
    return INITIAL_SUITE
  })

  const [activeScenarioId, setActiveScenarioId] = useState(() => suite.scenarios[0]?.id || '')
  const [editingScenarioId, setEditingScenarioId] = useState(null)
  const [viewMode, setViewMode] = useState('steps') // 'steps' | 'txt'

  // Site externo embutido (via /proxy)
  const [urlInput, setUrlInput] = useState('')
  const [activeProxyUrl, setActiveProxyUrl] = useState('')
  const [iframeKey, setIframeKey] = useState(0)

  const [copiedScript, setCopiedScript] = useState(false)
  const [copiedTxt, setCopiedTxt] = useState(false)
  const [toast, setToast] = useState(null)

  const bookmarkletRef = useRef(null)
  const activeScenario = suite.scenarios.find(s => s.id === activeScenarioId) || suite.scenarios[0]
  const activeScenarioIdRef = useRef(activeScenarioId)
  const processedIds = useRef(new Set())
  const lastPollRef = useRef(0)

  useEffect(() => {
    lastPollRef.current = Date.now()
  }, [])

  useEffect(() => {
    activeScenarioIdRef.current = activeScenario?.id || ''
  }, [activeScenario])

  useEffect(() => {
    try {
      localStorage.setItem('cypress_recorder_clean_v1', JSON.stringify(suite))
    } catch {}
  }, [suite])

  // Configura href do Bookmarklet diretamente no DOM nativo
  useEffect(() => {
    if (bookmarkletRef.current) {
      const origin = window.location.origin
      bookmarkletRef.current.setAttribute('href', getBookmarkletHref(origin))
    }
  }, [])

  const notify = (msg) => {
    setToast(msg)
    setTimeout(() => setToast(null), 2200)
  }

  const addStepToActiveScenario = (step) => {
    if (!step) return
    const key = step.id || `${step.type}_${step.selector}_${step.timestamp}`
    if (processedIds.current.has(key)) return
    processedIds.current.add(key)

    const targetId = activeScenarioIdRef.current
    setSuite(prev => ({
      ...prev,
      scenarios: prev.scenarios.map(sc => {
        if (sc.id !== targetId) return sc
        if (sc.steps.some(s => s.id === step.id)) return sc
        return { ...sc, steps: [...sc.steps, step] }
      })
    }))

    notify(`${BADGE_LABEL[step.type] || step.type}: ${step.componentName || step.selector}`)
  }

  // Escuta passos vindos do iframe (/proxy), WebSocket do Vite e polling fallback
  useEffect(() => {
    const onMessage = (e) => {
      if (e.origin === window.location.origin && e.data?.type === 'CY_PROXY_STEP' && e.data.step) {
        addStepToActiveScenario(e.data.step)
      }
    }
    window.addEventListener('message', onMessage)

    if (import.meta.hot) {
      import.meta.hot.on('cypress-flow:step', (data) => {
        if (data?.step) addStepToActiveScenario(data.step)
      })
    }

    const timer = setInterval(() => {
      fetch(`/api/poll-steps?since=${lastPollRef.current}`)
        .then(r => r.json())
        .then(data => {
          if (Array.isArray(data?.steps)) {
            data.steps.forEach(s => addStepToActiveScenario(s))
          }
          if (data?.serverTime) lastPollRef.current = data.serverTime
        })
        .catch(() => {})
    }, 1000)

    return () => {
      window.removeEventListener('message', onMessage)
      clearInterval(timer)
    }
  }, [])

  // Permite colar JSON do gravador direto com Ctrl+V caso o site externo bloqueie localhost
  useEffect(() => {
    const onPaste = (e) => {
      if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return
      const text = e.clipboardData?.getData('text') || ''
      if (!text.trim().startsWith('[') && !text.trim().startsWith('{')) return
      try {
        const parsed = JSON.parse(text)
        const list = Array.isArray(parsed) ? parsed : [parsed]
        if (list.length && list[0]?.type) {
          list.forEach(addStepToActiveScenario)
        }
      } catch {}
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [])

  const handleOpenSiteInside = (e) => {
    e.preventDefault()
    const raw = urlInput.trim()
    if (!raw) return
    const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`
    setUrlInput(normalized)
    setActiveProxyUrl(normalized)
    setIframeKey(k => k + 1)
    if (!suite.baseUrl || suite.baseUrl === '/login') {
      setSuite(prev => ({ ...prev, baseUrl: normalized }))
    }
  }

  const handleCopyF12Script = () => {
    navigator.clipboard.writeText(getRecorderScript(window.location.origin, false))
    setCopiedScript(true)
    notify('Script copiado! Cole no Console (F12) do site externo.')
    setTimeout(() => setCopiedScript(false), 2000)
  }

  const handleAddScenario = () => {
    const newId = 'sc_' + Date.now()
    setSuite(prev => ({
      ...prev,
      scenarios: [...prev.scenarios, { id: newId, title: `Sub-parte ${prev.scenarios.length + 1}`, steps: [] }]
    }))
    setActiveScenarioId(newId)
    setEditingScenarioId(newId)
  }

  const handleDeleteScenario = (id) => {
    if (suite.scenarios.length <= 1) return
    setSuite(prev => {
      const next = prev.scenarios.filter(s => s.id !== id)
      if (activeScenarioId === id && next[0]) setActiveScenarioId(next[0].id)
      return { ...prev, scenarios: next }
    })
  }

  const handleRenameScenario = (id, title) => {
    setSuite(prev => ({
      ...prev,
      scenarios: prev.scenarios.map(s => s.id === id ? { ...s, title } : s)
    }))
  }

  const handleDeleteStep = (stepIndex) => {
    setSuite(prev => ({
      ...prev,
      scenarios: prev.scenarios.map(sc => {
        if (sc.id !== activeScenario.id) return sc
        return { ...sc, steps: sc.steps.filter((_, i) => i !== stepIndex) }
      })
    }))
  }

  const handleClearScenarioSteps = () => {
    setSuite(prev => ({
      ...prev,
      scenarios: prev.scenarios.map(sc => sc.id === activeScenario.id ? { ...sc, steps: [] } : sc)
    }))
  }

  const promptText = generateCypressTextPrompt(suite)

  const handleCopyTxt = () => {
    navigator.clipboard.writeText(promptText)
    setCopiedTxt(true)
    setTimeout(() => setCopiedTxt(false), 2000)
  }

  const handleDownloadTxt = () => {
    const blob = new Blob([promptText], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${(suite.title || 'cypress').toLowerCase().replace(/[^a-z0-9]+/g, '_')}.txt`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="flex flex-col h-screen w-screen bg-slate-950 text-slate-100 overflow-hidden">
      {toast && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 bg-emerald-600 text-white px-3.5 py-1.5 rounded-full text-xs font-medium shadow-lg">
          {toast}
        </div>
      )}

      {/* Barra 1: Captura Externa + Exportar .txt */}
      <header className="px-4 py-2.5 border-b border-slate-800/80 bg-slate-900/60 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2.5">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          <span className="font-bold text-sm text-white">Cypress Recorder</span>
        </div>

        {/* Barra de URL para tentar rodar dentro do app */}
        <form onSubmit={handleOpenSiteInside} className="flex items-center gap-1.5 flex-1 max-w-md">
          <div className="relative flex-1">
            <Globe className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2" />
            <input
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="URL do site para abrir aqui (ex: http://localhost:3000)"
              className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-8 pr-2.5 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-emerald-500"
            />
          </div>
          <button
            type="submit"
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 border border-slate-700 transition"
          >
            Abrir aqui
          </button>
        </form>

        {/* Gravação em aba externa + Saída .txt */}
        <div className="flex items-center gap-2">
          <a
            ref={bookmarkletRef}
            onClick={(e) => {
              e.preventDefault()
              notify('Arraste este botão para a Barra de Favoritos!')
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 border border-emerald-500/30 text-xs font-semibold cursor-grab active:cursor-grabbing"
            title="Arraste para os favoritos para gravar em qualquer aba"
          >
            <Bookmark className="w-3.5 h-3.5 fill-current" />
            Favorito
          </a>

          <button
            onClick={handleCopyF12Script}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold transition"
            title="Copia o código para colar no Console (F12) do site externo"
          >
            {copiedScript ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-slate-400" />}
            {copiedScript ? 'Copiado!' : 'Copiar F12'}
          </button>

          <div className="h-4 w-px bg-slate-800 mx-0.5" />

          <button
            onClick={handleCopyTxt}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition"
          >
            {copiedTxt ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedTxt ? 'Copiado' : 'Copiar .txt'}
          </button>

          <button
            onClick={handleDownloadTxt}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold transition"
            title="Baixar arquivo .txt"
          >
            <Download className="w-3.5 h-3.5" /> .txt
          </button>
        </div>
      </header>

      {/* Barra 2: Função Geral (describe) e Sub-partes (it) em linha única */}
      <div className="px-4 py-2 border-b border-slate-800/80 bg-slate-950 flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-slate-500">Função:</span>
            <input
              type="text"
              value={suite.title}
              onChange={(e) => setSuite(prev => ({ ...prev, title: e.target.value }))}
              className="bg-slate-900 border border-slate-800 rounded-md px-2 py-1 text-xs font-semibold text-white w-36 focus:outline-none focus:border-emerald-500"
            />
          </div>

          <span className="text-slate-700">/</span>

          <div className="flex items-center gap-1.5 flex-wrap">
            {suite.scenarios.map(sc => {
              const isActive = sc.id === activeScenario?.id
              const isEditing = editingScenarioId === sc.id
              return (
                <div
                  key={sc.id}
                  onClick={() => setActiveScenarioId(sc.id)}
                  className={`group inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs cursor-pointer border transition ${
                    isActive
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 font-semibold'
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {isEditing ? (
                    <input
                      autoFocus
                      type="text"
                      value={sc.title}
                      onChange={(e) => handleRenameScenario(sc.id, e.target.value)}
                      onBlur={() => setEditingScenarioId(null)}
                      onKeyDown={(e) => { if (e.key === 'Enter') setEditingScenarioId(null) }}
                      onClick={(e) => e.stopPropagation()}
                      className="bg-transparent text-xs text-white focus:outline-none w-28"
                    />
                  ) : (
                    <span onDoubleClick={() => setEditingScenarioId(sc.id)}>
                      {sc.title} <span className="opacity-60 text-[10px]">({sc.steps.length})</span>
                    </span>
                  )}

                  {isActive && !isEditing && (
                    <button
                      onClick={(e) => { e.stopPropagation(); setEditingScenarioId(sc.id) }}
                      className="opacity-60 hover:opacity-100"
                      title="Renomear"
                    >
                      <Pencil className="w-2.5 h-2.5" />
                    </button>
                  )}

                  {suite.scenarios.length > 1 && (
                    <button
                      onClick={(e) => { e.stopPropagation(); handleDeleteScenario(sc.id) }}
                      className="opacity-0 group-hover:opacity-100 text-slate-500 hover:text-rose-400"
                      title="Remover"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              )
            })}

            <button
              onClick={handleAddScenario}
              className="inline-flex items-center gap-0.5 px-2 py-1 rounded-md text-xs text-emerald-400 hover:bg-slate-900 transition"
              title="Nova sub-parte (it)"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Toggle Passos / Ver .txt */}
        <div className="flex items-center gap-2">
          {activeScenario?.steps?.length > 0 && (
            <button
              onClick={handleClearScenarioSteps}
              className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-rose-400 transition mr-1"
            >
              <Eraser className="w-3.5 h-3.5" /> Limpar
            </button>
          )}
          <div className="flex bg-slate-900 border border-slate-800 rounded-lg p-0.5 text-[11px]">
            <button
              onClick={() => setViewMode('steps')}
              className={`px-2.5 py-1 rounded-md font-medium transition ${
                viewMode === 'steps' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Passos ({activeScenario?.steps?.length || 0})
            </button>
            <button
              onClick={() => setViewMode('txt')}
              className={`px-2.5 py-1 rounded-md font-medium transition ${
                viewMode === 'txt' ? 'bg-slate-800 text-emerald-400' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Ver .txt
            </button>
          </div>
        </div>
      </div>

      {/* Área Principal */}
      <div className="flex-1 flex overflow-hidden">
        {/* Se um site foi aberto dentro do app, mostra o iframe à esquerda */}
        {activeProxyUrl && (
          <div className="flex-1 flex flex-col border-r border-slate-800 bg-white">
            <div className="px-3 py-1.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between text-xs text-slate-400">
              <span className="truncate font-mono text-[11px]">{activeProxyUrl}</span>
              <div className="flex items-center gap-2 flex-shrink-0">
                <span className="hidden md:inline text-[10px] text-slate-500">
                  Se o site bloquear/quebrar, use Favorito ou Copiar F12 na outra aba
                </span>
                <button
                  onClick={() => setIframeKey(k => k + 1)}
                  className="p-1 hover:text-white"
                  title="Recarregar"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => setActiveProxyUrl('')}
                  className="p-1 hover:text-rose-400"
                  title="Fechar site"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <iframe
              key={iframeKey}
              src={`/proxy?url=${encodeURIComponent(activeProxyUrl)}`}
              title="Site Externo"
              className="flex-1 w-full border-0 bg-white"
            />
          </div>
        )}

        {/* Painel de Passos ou Visualização do .txt */}
        <main className={`${activeProxyUrl ? 'w-96 flex-shrink-0' : 'flex-1'} flex flex-col overflow-hidden bg-slate-950`}>
          {viewMode === 'txt' ? (
            <textarea
              readOnly
              value={promptText}
              className="flex-1 w-full max-w-4xl mx-auto bg-transparent p-6 text-xs font-mono text-slate-300 leading-relaxed resize-none focus:outline-none"
            />
          ) : !activeScenario?.steps?.length ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center px-6 max-w-md mx-auto space-y-2.5">
              <p className="text-sm font-medium text-slate-300">
                Gravando em "{activeScenario?.title}"
              </p>
              <p className="text-xs text-slate-500 leading-relaxed">
                Cole a URL do site acima para tentar abrir aqui dentro, ou abra o site em outra aba e ative usando <strong className="text-emerald-400">Favorito</strong> / <strong className="text-slate-300">Copiar F12</strong>.
              </p>
            </div>
          ) : (
            <div className={`flex-1 overflow-y-auto p-5 space-y-2 ${!activeProxyUrl ? 'max-w-3xl w-full mx-auto' : ''}`}>
              {activeScenario.steps.map((step, idx) => (
                <div
                  key={step.id || idx}
                  className="group flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg bg-slate-900/50 border border-slate-800/80 hover:border-slate-700 transition"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <span className="text-[11px] font-mono text-slate-500 w-5">{idx + 1}.</span>
                    <span className={`px-2 py-0.5 rounded border text-[10px] font-mono font-semibold flex-shrink-0 ${BADGE_STYLE[step.type] || 'text-slate-400 bg-slate-800 border-slate-700'}`}>
                      {BADGE_LABEL[step.type] || step.type}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-medium text-slate-200 truncate">{step.componentName}</span>
                        {step.value && (
                          <span className="font-mono text-[11px] text-emerald-400 truncate">"{step.value}"</span>
                        )}
                      </div>
                      {step.selector && step.selector !== 'url' && (
                        <div className="text-[11px] font-mono text-slate-500 truncate">
                          {step.selector.startsWith('contains(') ? `cy.${step.selector}` : `cy.get('${step.selector}')`}
                        </div>
                      )}
                    </div>
                  </div>

                  <button
                    onClick={() => handleDeleteStep(idx)}
                    className="opacity-0 group-hover:opacity-100 p-1 text-slate-500 hover:text-rose-400 transition"
                    title="Remover passo"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </main>
      </div>
    </div>
  )
}
