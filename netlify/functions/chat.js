export default async (req) => {
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Content-Type": "application/json",
  };

  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers,
    });
  }

  try {
    const apiKey = process.env.GEMINI_API_KEY;
    const rawBody = await req.json();

    let geminiBody = rawBody;

    // បំប្លែង "messages" ទៅជា "contents" របស់ Gemini ដោយស្វ័យប្រវត្តិ
    if (Array.isArray(rawBody.messages)) {
      const contents = rawBody.messages.map((msg) => ({
        role: msg.role === "assistant" || msg.role === "model" ? "model" : "user",
        parts: Array.isArray(msg.parts)
          ? msg.parts
          : [{ text: typeof msg.content === "string" ? msg.content : String(msg.text || msg.content || "") }],
      }));
      geminiBody = { contents };
    }

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(geminiBody),
      }
    );

    const data = await response.json();

    if (!response.ok) {
      return new Response(JSON.stringify(data), { status: response.status, headers });
    }

    // ទាញយកអត្ថបទចម្លើយពី Gemini ហើយដាក់ចូលក្នុង field "reply"
    const replyText =
      data?.candidates?.[0]?.content?.parts?.[0]?.text ||
      "Sorry, I could not generate a response.";

    return new Response(
      JSON.stringify({
        reply: replyText,
        ...data,
      }),
      { status: 200, headers }
    );
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers,
    });
  }
};
