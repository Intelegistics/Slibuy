/**
 * sliBuy's live feed. Its bid page answers "ok" to every bid, accepted or not, and sends the real
 * outcome over this socket (socket.io 1.x). Listening is public; nothing is sent but the handshake.
 */
const FEED = 'wss://www.slibuy.com/socket.io/?EIO=2&transport=websocket';

/** Listen for the next result of `member` bidding on auction `pid`. Start this before placing the bid. */
export function listenForBid(pid, member) {
  let socket, found, opened;
  const ready = new Promise(resolve => { opened = resolve; });
  const outcome = new Promise(resolve => { found = resolve; });
  try {
    socket = new WebSocket(FEED);
    socket.onmessage = ({ data }) => {
      if (typeof data !== 'string') return;
      if (data.startsWith('40')) return opened(true);
      if (!data.startsWith('42["bidAddtime"')) return;
      try {
        const [, message] = JSON.parse(data.slice(2));
        if (String(message.id) === String(pid) && String(message.bpop_cbidder) === String(member)) found(message);
      } catch { /* Not a message we understand. */ }
    };
    socket.onerror = socket.onclose = () => { opened(false); found(null); };
  } catch { opened(false); found(null); }
  const within = (promise, ms) => Promise.race([promise, new Promise(resolve => setTimeout(resolve, ms, null))]);
  return { ready: ms => within(ready, ms), result: ms => within(outcome, ms), close: () => { try { socket?.close(); } catch { /* Already closed. */ } } };
}
