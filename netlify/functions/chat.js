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

    if (Array.isArray(rawBody.messages)) {
      const contents = rawBody.messages.map((msg) => {
        const parts = [];

        if (Array.isArray(msg.parts)) {
          parts.push(...msg.parts);
        } else if (Array.isArray(msg.content)) {
          for (const item of msg.content) {
            if (typeof item === "string") {
              parts.push({ text: item });
            } else if (item.type === "text" && item.text) {
              parts.push({ text: item.text });
            } else if (item.type === "image_url" && item.image_url?.url) {
              const match = item.image_url.url.match(/^data:(.+);base64,(.+)$/);
              if (match) {
                parts.push({
                  inlineData: { mimeType: match[1], data: match[2] },
                });
              }
            }
          }
        } else {
          if (msg.content) parts.push({ text: String(msg.content) });
          else if (msg.text) parts.push({ text: String(msg.text) });
        }

        // គាំទ្រករណី App ផ្ញើរូបភាពតាម field ដាច់ដោយឡែក
        if (msg.image && typeof msg.image === "string") {
          const match = msg.image.match(/^data:(.+);base64,(.+)$/);
          if (match) {
            parts.push({
              inlineData: { mimeType: match[1], data: match[2] },
            });
          } else {
            parts.push({
              inlineData: { mimeType: "image/jpeg", data: msg.image },
            });
          }
        }

        if (parts.length === 0) {
          parts.push({ text: "" });
        }

        return {
          role: msg.role === "assistant" || msg.role === "model" ? "model" : "user",
          parts,
        };
      });

      geminiBody = {
        contents,
        generationConfig: {
          maxOutputTokens: 2048,
        },
      };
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
