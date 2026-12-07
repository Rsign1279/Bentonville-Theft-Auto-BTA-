/** A CoopTransport that carries crew messages over the lobby WebSocket, alongside
 * LocalLoopbackTransport. Only seat-agnostic relay intents and board snapshots travel:
 * the server stamps the sender, routes intents to the host and snapshots to everyone else. */
import type {CoopMessage, CoopTransport, PartnerBoardView} from '../systems/coop'
import {COOP_SYMBOLS, type CoopBoardWire, type CoopSymbol, type CoopWire} from './protocol'

export type CoopSender = (message: CoopWire) => boolean

export function boardToWire(board: PartnerBoardView): CoopBoardWire {
  if (!board) return null
  const symbols = board.symbols.filter((s): s is CoopSymbol => COOP_SYMBOLS.includes(s as CoopSymbol)).slice(0, 12)
  return {symbols, index: Math.max(0, Math.min(12, Math.floor(board.index))), seconds: Math.max(0, Math.min(600, Math.round(board.assistantSeconds * 100) / 100))}
}

/** What a partner needs to act on: the board changes meaning only when the cue index,
 * the symbols or the "partner is confirming" pause change. Used to avoid resending every frame. */
export function boardKey(board: PartnerBoardView) {
  return board ? `${board.symbols.join(',')}|${board.index}|${board.assistantSeconds > 0 ? 1 : 0}` : 'none'
}

export function toWire(message: CoopMessage): CoopWire | null {
  if (message.type === 'intent') return {type: 'intent', from: 'me', seq: message.seq, intent: message.intent}
  const board = message.snapshot.world.board as PartnerBoardView | undefined
  return {type: 'snapshot', from: 'me', seq: message.seq, tick: message.snapshot.tick, board: boardToWire(board ?? null)}
}

export function fromWire(wire: CoopWire): CoopMessage {
  if (wire.type === 'intent') return {type: 'intent', from: wire.from, seq: wire.seq, intent: wire.intent}
  const board = wire.board && {symbols: wire.board.symbols, index: wire.board.index, assistantSeconds: wire.board.seconds}
  return {type: 'snapshot', from: wire.from, seq: wire.seq, snapshot: {version: 1, tick: wire.tick, crew: [], world: {board}}}
}

export class WebSocketCoopTransport implements CoopTransport {
  private inbox: CoopMessage[] = []
  private closed = false
  constructor(private readonly sender: CoopSender) {}
  send(message: CoopMessage) {
    if (this.closed) return
    const wire = toWire(message)
    if (wire) this.sender(wire)
  }
  /** Called by the session when the server relays a crew message. */
  deliver(wire: CoopWire) { if (!this.closed && this.inbox.length < 64) this.inbox.push(fromWire(wire)) }
  receive() { const out = this.inbox; this.inbox = []; return out }
  close() { this.closed = true; this.inbox = [] }
  get pending() { return this.inbox.length }
}
