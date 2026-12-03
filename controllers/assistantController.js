import mongoose from "mongoose";
import foodModel from "../models/foodModel.js";

const MAX_MESSAGE_LENGTH = 500;
const MAX_CART_QUANTITY = 99;

const chat = async (req, res) => {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const message = typeof body.message === "string" ? body.message.trim() : "";
    if (!message || message.length > MAX_MESSAGE_LENGTH) {
        return res.status(400).json({
            success: false,
            message: `Message must be between 1 and ${MAX_MESSAGE_LENGTH} characters.`,
        });
    }

    const apiKey = process.env.DEEPSEEK_API_KEY;
    if (!apiKey) {
        return res.status(503).json({
            success: false,
            message: "The AI assistant is not configured yet. Please try again later.",
        });
    }

    try {
        const [menu, cart] = await Promise.all([
            foodModel.find({})
                .select("name description price category stock available")
                .sort({ name: 1 })
                .limit(60)
                .lean(),
            (async () => {
                if (!Array.isArray(body.cart)) return [];
                const requestedCart = body.cart
                    .filter((item) =>
                        item &&
                        typeof item.foodId === "string" &&
                        mongoose.Types.ObjectId.isValid(item.foodId) &&
                        Number.isInteger(Number(item.quantity)) &&
                        Number(item.quantity) > 0 &&
                        Number(item.quantity) <= MAX_CART_QUANTITY
                    )
                    .slice(0, 100);
                if (!requestedCart.length) return [];
                const ids = requestedCart.map((item) => item.foodId);
                const foods = await foodModel.find({ _id: { $in: ids } }).select("name").lean();
                const names = new Map(foods.map((food) => [food._id.toString(), food.name]));
                return requestedCart
                    .filter((item) => names.has(item.foodId))
                    .map((item) => ({
                        foodId: item.foodId,
                        name: names.get(item.foodId),
                        quantity: Number(item.quantity),
                    }));
            })(),
        ]);

        const availableMenu = menu.filter((food) => food.available !== false && Number(food.stock ?? 100) > 0);
        const history = Array.isArray(body.history)
            ? body.history
                .filter((entry) =>
                    entry &&
                    ["user", "assistant"].includes(entry.role) &&
                    typeof entry.content === "string"
                )
                .slice(-8)
                .map((entry) => ({ role: entry.role, content: entry.content.slice(0, MAX_MESSAGE_LENGTH) }))
            : [];
        const cartSummary = cart.length
            ? cart.map((item) => `${item.quantity} x ${item.name}`).join(", ")
            : "empty";
        const cartQuantities = new Map(cart.map((item) => [item.foodId, item.quantity]));

        const systemPrompt = [
            "You are HungerPoint's friendly food ordering assistant.",
            "Use only the supplied menu and never invent ingredients, dietary facts, prices, availability, delivery estimates, or policies.",
            "If asked about dietary needs or allergens, explain that the menu data may not confirm them and recommend contacting the restaurant.",
            "You may recommend dishes, answer menu questions, and guide the customer to the cart.",
            "Never place, claim to place, or confirm an order. Customers must review checkout and submit it themselves.",
            "Return a JSON object with exactly these fields: reply (a concise, helpful string) and suggestions (an array of objects with foodId and quantity).",
            "Suggest up to three available dishes when relevant. Only suggest dishes from the supplied menu, using their exact id.",
            "Suggestions are only recommendations; the customer must click Add to cart for each one.",
            "Use quantity 1 unless the customer clearly requests a different quantity, and never exceed 10.",
            "If no menu item is relevant, return an empty suggestions array.",
            `Cart: ${cartSummary}.`,
            `Available menu: ${JSON.stringify(availableMenu.map((food) => ({
                id: food._id.toString(),
                name: food.name.slice(0, 100),
                description: food.description.slice(0, 240),
                category: food.category.slice(0, 80),
                price: food.price,
            })))}`,
        ].join("\n");

        const baseUrl = (process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com").replace(/\/$/, "");
        const apiResponse = await fetch(`${baseUrl}/chat/completions`, {
            method: "POST",
            headers: {
                Authorization: `Bearer ${apiKey}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                model: process.env.DEEPSEEK_MODEL || "deepseek-chat",
                temperature: 0.4,
                max_tokens: 500,
                response_format: { type: "json_object" },
                messages: [
                    { role: "system", content: systemPrompt },
                    ...history,
                    { role: "user", content: message },
                ],
            }),
            signal: AbortSignal.timeout(20000),
        });

        if (!apiResponse.ok) {
            console.error("DeepSeek assistant request failed with status:", apiResponse.status);
            return res.status(502).json({
                success: false,
                message: "The assistant is temporarily unavailable. Please try again.",
            });
        }

        const completion = await apiResponse.json();
        const content = completion.choices?.[0]?.message?.content;
        if (typeof content !== "string") {
            throw new Error("DeepSeek returned an empty assistant response.");
        }

        const jsonContent = content.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
        const result = JSON.parse(jsonContent);
        const reply = typeof result.reply === "string" ? result.reply.trim().slice(0, 1200) : "";
        if (!reply) throw new Error("DeepSeek returned an invalid assistant response.");

        const suggestions = Array.isArray(result.suggestions) ? result.suggestions : [];
        const menuById = new Map(menu.map((food) => [food._id.toString(), food]));
        const validatedSuggestions = [];
        const seen = new Set();
        for (const suggestion of suggestions.slice(0, 3)) {
            const foodId = typeof suggestion?.foodId === "string" ? suggestion.foodId : "";
            const food = menuById.get(foodId);
            const quantity = Number(suggestion?.quantity);
            const remainingStock = food
                ? Number(food.stock ?? 100) - (cartQuantities.get(foodId) || 0)
                : 0;
            if (
                !food ||
                seen.has(foodId) ||
                food.available === false ||
                remainingStock < 1 ||
                !Number.isInteger(quantity) ||
                quantity < 1 ||
                quantity > 10
            ) {
                continue;
            }
            seen.add(foodId);
            validatedSuggestions.push({
                foodId,
                name: food.name.slice(0, 100),
                description: food.description.slice(0, 240),
                price: food.price,
                quantity: Math.min(quantity, remainingStock),
            });
        }

        return res.json({ success: true, reply, suggestions: validatedSuggestions });
    } catch (error) {
        console.error("Failed to process assistant chat:", error);
        return res.status(502).json({
            success: false,
            message: "The assistant is temporarily unavailable. Please try again.",
        });
    }
};

export { chat };
