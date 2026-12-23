/**
 * Genie guide — decides, from the live page state, what the user should do next.
 *
 * [GENIE | Created 2026-12-08 16:30 IST (+05:30)]
 *
 * Pure function (no React, no DOM) so the guidance is fully driven by state and unit-testable.
 * Targets refer to elements marked with data-genie="<target>" in the page.
 * Action keys (e.g. 'focusChat', 'goDataInput') are executed by the page that mounts <GenieGuide/>.
 */

const STAGES = [
  { id: 'template', label: 'Template' },
  { id: 'business', label: 'Business Input' },
  { id: 'data', label: 'Data Input' },
  { id: 'review', label: 'Review' },
  { id: 'twin', label: 'Knowledge Graph' },
]

/** Latest Model Eval result, only if it belongs to the user's most recent message. */
export function latestEval(messages = []) {
  let lastUser = -1
  let lastEval = -1
  messages.forEach((m, i) => {
    if (m.role === 'user') lastUser = i
    if (m.role !== 'user' && m.meta?.model_eval?.verdict) lastEval = i
  })
  return lastEval > lastUser ? messages[lastEval].meta.model_eval : null
}

/**
 * @param {object} s
 *   mode: 'business' | 'upload' | 'gap'
 *   loading, chatReady, openQuestion, answered, planComplete, awaitingDecision, messages,
 *   selectedNodeName, activeRightTab, filesCount, gapStats, domainName
 */
export function buildBusinessInputGuide(s = {}) {
  const domain = s.domainName || 'this area'
  const answered = s.answered || 0
  const files = s.filesCount || 0
  const ev = latestEval(s.messages)

  // ---------------------------------------------------------------- journey (where am I?)
  const businessDone = answered >= 1 || s.planComplete
  const dataDone = files > 0
  const currentStage = s.mode === 'business' ? 'business' : s.mode === 'gap' ? 'review' : 'data'
  const journey = STAGES.map((st) => {
    let status = 'todo'
    if (st.id === 'template') status = 'done'
    if (st.id === 'business') status = businessDone ? 'done' : 'todo'
    if (st.id === 'data') status = dataDone ? 'done' : 'todo'
    if (st.id === currentStage) status = 'current'
    return { ...st, status }
  })

  // ---------------------------------------------------------------- next step (what now?)
  let step
  if (s.loading) {
    step = {
      id: 'loading',
      title: 'One moment…',
      text: 'I’m updating the knowledge graph with your latest input. This only takes a few seconds.',
      actions: [],
    }
  } else if (s.mode === 'gap') {
    const g = s.gapStats || {}
    step = {
      id: 'gap',
      title: 'Check what’s different in your data',
      text: `Items shown in red don’t match between your data and the model${g.discrepancies != null ? ` (${g.discrepancies} found)` : ''}. Look them over, then move on to Review.`,
      target: 'graph',
      actions: [
        { label: 'Show me the gaps', target: 'gap-bar' },
        { label: 'Go to Review', action: 'goReview', primary: true },
      ],
    }
  } else if (s.mode === 'upload') {
    step = files === 0
      ? {
        id: 'upload-empty',
        title: 'Upload your business data',
        text: 'Drag a file (Excel, CSV, PDF, Word, SQL or text) into the upload box, or click it to browse. I’ll read it and compare it with your model.',
        target: 'upload-zone',
        actions: [
          { label: 'Show me where', target: 'upload-zone', primary: true },
          { label: 'Back to Business Input', action: 'backToGraph' },
        ],
      }
      : {
        id: 'upload-done',
        title: 'Great — now compare your data with the model',
        text: `You’ve uploaded ${files} file${files === 1 ? '' : 's'}. Run the gap check to see what your data has that the model doesn’t (and vice versa).`,
        target: 'upload-zone',
        actions: [
          { label: 'Run gap check', action: 'runGap', primary: true },
          { label: 'Skip to Review', action: 'goReview' },
        ],
      }
  } else if (!s.chatReady) {
    step = {
      id: 'chat-starting',
      title: 'Getting the chat ready…',
      text: 'The assistant is preparing its first question about your business.',
      target: 'chat-tab',
      actions: [],
    }
  } else if (ev && (ev.verdict === 'blocked' || ev.summary?.ops_held > 0)) {
    step = {
      id: `eval-${ev.verdict}-${ev.summary?.ops_held || 0}`,
      title: ev.verdict === 'blocked' ? 'Your last answer wasn’t saved' : 'Part of your last answer wasn’t added',
      text: 'The quick check found something to fix. Read the chatbot’s reply — it says exactly what to change — then type your corrected answer.',
      target: 'chat-thread',
      actions: [
        { label: 'Show me the reply', target: 'chat-thread' },
        { label: 'Type my correction', action: 'focusChat', primary: true },
      ],
    }
  } else if (s.awaitingDecision) {
    step = {
      id: 'decision',
      title: 'Keep going or move on?',
      text: 'The main questions are covered. Click “Continue” to add more detail, or “Proceed” when you’re happy.',
      target: 'session-decision',
      actions: [{ label: 'Show me the buttons', target: 'session-decision', primary: true }],
    }
  } else if (s.planComplete || (answered >= 3 && !s.openQuestion)) {
    step = {
      id: 'business-complete',
      title: 'Business input done — add your data next',
      text: `Nice work! ${domain} now reflects how your business works. Next, upload your real data so the model can be checked against it.`,
      target: 'next-button',
      actions: [
        { label: 'Go to Data Input', action: 'goDataInput', primary: true },
        { label: 'Show me the button', target: 'next-button' },
      ],
    }
  } else if (s.openQuestion && answered === 0) {
    step = {
      id: 'first-question',
      title: 'Answer the first question',
      text: 'Read the question in the chat and reply in your own words — like explaining it to a new colleague. Your answer updates the graph on the left automatically.',
      target: 'chat-input',
      actions: [
        { label: 'Take me to the answer box', action: 'focusChat', primary: true },
        { label: 'Not sure? Skip it', target: 'skip' },
      ],
    }
  } else if (s.openQuestion) {
    step = {
      id: `question-${answered + 1}`,
      title: `Question ${answered + 1} — keep going`,
      text: answered >= 2
        ? 'You can keep answering to add more detail, or move to Data Input whenever you’re ready.'
        : 'Answer the next question in the chat. Watch the graph on the left grow with each answer.',
      target: 'chat-input',
      actions: [
        { label: 'Answer now', action: 'focusChat', primary: true },
        ...(answered >= 2 ? [{ label: 'Go to Data Input', action: 'goDataInput' }] : [{ label: 'See the graph', target: 'graph' }]),
      ],
    }
  } else {
    step = {
      id: 'chat-free',
      title: 'Tell the assistant about your business',
      text: 'Describe a process, a team, a rule or a report you use. You can also click any box in the graph to learn about it.',
      target: 'chat-input',
      actions: [
        { label: 'Start typing', action: 'focusChat', primary: true },
        { label: 'Explore the graph', target: 'graph' },
      ],
    }
  }

  // Context hint: an entity is selected
  const hint = s.selectedNodeName && s.mode === 'business'
    ? `You selected “${s.selectedNodeName}”. Open “Entity Specs” to see what it means, or ask the chatbot about it.`
    : null

  // ---------------------------------------------------------------- tips (common questions)
  const tips = s.mode === 'business'
    ? [
      { q: 'What is this page for?', a: `Here you teach the model how your business runs. The chatbot asks questions; your answers update the graph of ${domain}.`, target: 'graph' },
      { q: 'What are the boxes and lines?', a: 'Each box is a business item (like a budget or a forecast). Lines show how they connect. Click a box to see its details.', target: 'graph' },
      { q: 'Where do I type?', a: 'Use the box at the bottom of the chat on the right. Press Enter to send.', target: 'chat-input' },
      { q: 'What is “Quick check”?', a: 'Every answer is checked before it’s added. If something is unclear, duplicated or private, it isn’t added and the chatbot tells you how to fix it.', target: 'chat-thread' },
      { q: 'How do I see details of a box?', a: 'Click the box in the graph, then open the “Entity Specs” tab.', target: 'specs-tab' },
      { q: 'How do I go back to all models?', a: 'Use the “All Models” button at the top left.', target: 'all-models' },
      { q: 'What comes next?', a: 'After a few answers, click the green “Next” button (top right) to upload your data.', target: 'next-button' },
    ]
    : [
      { q: 'Which files can I upload?', a: 'Excel, CSV, PDF, Word, SQL and plain text files.', target: 'upload-zone' },
      { q: 'What happens to my file?', a: 'I read its columns and contents and compare them with your model to find what’s missing or new.', target: 'upload-zone' },
      { q: 'Where am I in the process?', a: 'The bar at the top shows all five stages. The highlighted one is where you are.', target: 'stepper' },
      { q: 'How do I go back?', a: 'Use “Back to Business Input” or click “Business Input” in the top bar.', target: 'stepper' },
    ]

  // ---------------------------------------------------------------- guided tour (step by step)
  const tour = s.mode === 'business'
    ? [
      { target: 'stepper', title: 'Your progress', text: 'These are the five stages. You’re on “Business Input”.' },
      { target: 'graph', title: 'Your business model', text: 'This picture shows the items in your business and how they connect. Click any box to learn more.' },
      { target: 'chat-tab', title: 'The chatbot', text: 'The assistant asks you questions here, one at a time.' },
      { target: 'chat-input', title: 'Type your answers here', text: 'Answer in plain words and press Enter. The graph updates automatically.' },
      { target: 'specs-tab', title: 'Item details', text: 'After clicking a box, open this tab to read what it means.' },
      { target: 'next-button', title: 'Move on', text: 'When you’ve answered a few questions, click here to upload your data.' },
    ]
    : [
      { target: 'stepper', title: 'Your progress', text: 'You’re on “Data Input”: add real business data.' },
      { target: 'upload-zone', title: 'Upload here', text: 'Drop files here or click to browse.' },
      { target: 'next-button', title: 'Then review', text: 'When your data is in, continue to Review.' },
    ]

  return { journey, step, hint, tips, tour }
}
