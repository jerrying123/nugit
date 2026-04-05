/**
 * FSM router for the nugit TUI.
 *
 * States:
 *   home        → opening screen: cwd view, review hub, remote search, quit
 *   loading     → full-screen loading animation (transient between states)
 *   repo_search → GitHub repo search (pick a remote repo to view)
 *   review_hub  → review hub repo list
 *   viewer      → stack viewer (entered after a repo + stack is resolved)
 *   split_flow  → split TUI (entered from within viewer)
 *
 * Transitions are driven by a simple async loop in run-tui.js. Each state
 * returns a "next state" descriptor; the router applies loading + clear
 * between major screen transitions automatically.
 */

/**
 * @typedef {"home" | "repo_search" | "review_hub" | "viewer" | "done"} TuiState
 *
 * @typedef {{ state: TuiState, repo?: string, ref?: string }} RouterCtx
 */

/**
 * Initial router context.
 * @returns {RouterCtx}
 */
export function createRouterCtx() {
  return { state: "home" };
}

/**
 * Transition to a new state, returning an updated context.
 * @param {RouterCtx} ctx
 * @param {TuiState} next
 * @param {Partial<RouterCtx>} [extra]
 * @returns {RouterCtx}
 */
export function transition(ctx, next, extra = {}) {
  return { ...ctx, state: next, ...extra };
}
