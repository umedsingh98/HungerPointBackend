import "dotenv/config";

const apiKey = process.env.DEEPSEEK_API_KEY;
if (!apiKey) {
    throw new Error("DEEPSEEK_API_KEY is required to run this assistant test.");
}

const baseUrl = (process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com").replace(/\/$/, "");
const response = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
    },
    body: JSON.stringify({
        model: process.env.DEEPSEEK_MODEL || "deepseek-chat",
        messages: [{ role: "user", content: "Hello!" }],
        max_tokens: 40,
    }),
});

if (!response.ok) {
    throw new Error(`DeepSeek request failed with status ${response.status}.`);
}

const completion = await response.json();
console.log(completion.choices?.[0]?.message?.content);
