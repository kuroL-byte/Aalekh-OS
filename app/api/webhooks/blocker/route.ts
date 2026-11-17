import { NextResponse } from 'next/server';

export async function POST(request: Request) {
  try {
    const payload = await request.json();
    const { record } = payload; // Contains the newly inserted row from blocker_alerts

    if (!record) {
      return NextResponse.json({ error: 'No record payload provided' }, { status: 400 });
    }

    const alertMessage = 
      `🚨 *L1 CRITICAL BLOCKER ALERT* 🚨\n\n` +
      `*Title:* ${record.title}\n` +
      `*Priority:* ${record.priority || 'CRITICAL'}\n` +
      `*Details:* ${record.description}\n` +
      `*Photo Proof:* ${record.photo_proof_url || 'N/A'}\n\n` +
      `Please inspect immediately in the CEO Cockpit.`;

    console.log('[L1 Blocker Dispatcher]:', alertMessage);

    // Optional: Dispatch to an external endpoint (e.g. WhatsApp Gateway, Slack, or Twilio)
    // const webhookUrl = process.env.WHATSAPP_WEBHOOK_URL;
    // if (webhookUrl) {
    //   await fetch(webhookUrl, {
    //     method: 'POST',
    //     headers: { 'Content-Type': 'application/json' },
    //     body: JSON.stringify({ text: alertMessage }),
    //   });
    // }

    return NextResponse.json({ success: true, dispatched: true, message: alertMessage });
  } catch (err: any) {
    console.error('Webhook error:', err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}