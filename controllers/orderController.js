import orderModel from "../models/orderModel.js";
import userModel from "../models/userModel.js";
import foodModel from "../models/foodModel.js";
import mongoose from "mongoose";
import Stripe from "stripe";

const requestError = (status, message) => Object.assign(new Error(message), { status });
const getStripe = () => process.env.STRIPE_SECRET_KEY ? new Stripe(process.env.STRIPE_SECRET_KEY) : null;
const isReplicaSetRequiredError = (error) =>
    /Transaction numbers are only allowed|replica set member or mongos|transactions are not supported/i.test(error.message || "");
const replicaSetRequiredMessage =
    "Order processing requires MongoDB running as a replica set or on MongoDB Atlas.";

const releaseOrder = async (orderId, restoreCart = false) => {
    const session = await mongoose.startSession();
    try {
        await session.withTransaction(async () => {
            const order = await orderModel.findById(orderId).session(session);
            if (!order || order.status === "Cancelled") return;
            if (!["Payment Pending", "Cancellation Pending"].includes(order.status)) return;
            if (order.paymentStatus === "paid") {
                throw requestError(409, "A paid order must be refunded before it can be cancelled.");
            }
            for (const item of order.items || []) {
                const itemId = item._id?.toString();
                const quantity = Number(item.quantity ?? item.qty ?? 0);
                if (!itemId || !mongoose.Types.ObjectId.isValid(itemId) || quantity <= 0) continue;
                await foodModel.updateOne({ _id: itemId }, { $inc: { stock: quantity } }, { session });
                if (restoreCart) {
                    await userModel.updateOne(
                        { _id: order.userId },
                        { $inc: { [`cartData.${itemId}`]: quantity } },
                        { session },
                    );
                }
            }
            order.status = "Cancelled";
            order.paymentStatus = order.paymentStatus === "pending" ? "failed" : order.paymentStatus;
            order.payment = false;
            await order.save({ session });
        });
    } finally {
        await session.endSession();
    }
};

//placing user order from frontend
const placeOrder = async (req, res) => {
    let session;
    try {
        session = await mongoose.startSession();
        const userId = req.body.userId;
        const { address } = req.body;
        if (!address || typeof address !== "object" || Array.isArray(address)) {
            return res.status(400).json({ success: false, message: "A valid address is required." });
        }
        const requiredAddressFields = ["firstName", "lastName", "email", "house", "area", "city", "state", "phone"];
        if (requiredAddressFields.some(field => typeof address[field] !== "string" || address[field].trim() === "")) {
            return res.status(400).json({ success: false, message: "Please complete all delivery information fields." });
        }
        const paymentMethod = req.body.paymentMethod || "cod";
        if (!["card", "cod"].includes(paymentMethod)) {
            return res.status(400).json({ success: false, message: "Invalid payment method." });
        }
        const stripe = paymentMethod === "card" ? getStripe() : null;
        if (paymentMethod === "card" && !stripe) {
            return res.status(503).json({
                success: false,
                message: "Secure card payments are not configured. Please choose Cash on Delivery."
            });
        }

        let placedOrder;
        await session.withTransaction(async () => {
            const user = await userModel.findById(userId).select("cartData").session(session);
            if (!user) throw requestError(404, "User not found.");

            const cartEntries = Object.entries(user.cartData || {});
            if (cartEntries.length === 0) throw requestError(400, "No items in order.");
            if (cartEntries.some(([id, quantity]) =>
                !mongoose.Types.ObjectId.isValid(id) ||
                !Number.isInteger(Number(quantity)) ||
                Number(quantity) <= 0
            )) {
                throw requestError(400, "Cart contains invalid items.");
            }

            const quantities = new Map(cartEntries.map(([id, quantity]) => [id, Number(quantity)]));
            const foods = await foodModel.find({
                _id: { $in: cartEntries.map(([id]) => id) }
            }).session(session);
            if (foods.length !== cartEntries.length) {
                throw requestError(409, "Cart contains unavailable food items.");
            }

            const items = [];
            for (const food of foods) {
                const quantity = quantities.get(food._id.toString());
                const availableStock = Number(food.stock ?? 100);
                if (food.available === false || availableStock < quantity) {
                    throw requestError(
                        409,
                        `${food.name} has only ${availableStock} item(s) available.`,
                    );
                }

                const updatedFood = await foodModel.findOneAndUpdate(
                    {
                        _id: food._id,
                        stock: { $gte: quantity },
                        available: { $ne: false }
                    },
                    { $inc: { stock: -quantity } },
                    { new: true, session },
                );
                if (!updatedFood) {
                    throw requestError(409, `${food.name} stock changed. Please review your cart.`);
                }
                items.push({ ...food.toObject(), quantity });
            }

            const subtotal = items.reduce((total, item) => total + item.price * item.quantity, 0);
            const deliveryFee = subtotal >= 500 ? 0 : 30;
            const discount = req.body.promoCode === "HUNGER10" ? Math.round(subtotal * 0.1) : 0;
            const amount = subtotal + deliveryFee - discount;

            placedOrder = new orderModel({
                userId,
                items,
                amount,
                address,
                status: paymentMethod === "card" ? "Payment Pending" : "Food Processing",
                paymentMethod,
                paymentStatus: paymentMethod === "card" ? "pending" : "unpaid",
                payment: false
            });
            await placedOrder.save({ session });
            await userModel.findByIdAndUpdate(userId, { cartData: {} }, { session });
        });

        if (paymentMethod === "card") {
            try {
                const frontendUrl = (process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/+$/, "");
                const checkoutSession = await stripe.checkout.sessions.create({
                    mode: "payment",
                    payment_method_types: ["card"],
                    line_items: [{
                        quantity: 1,
                        price_data: {
                            currency: "inr",
                            unit_amount: Math.round(placedOrder.amount * 100),
                            product_data: { name: `HungerPoint order #${placedOrder._id.toString().slice(-8)}` }
                        }
                    }],
                    metadata: { orderId: placedOrder._id.toString(), userId },
                    client_reference_id: placedOrder._id.toString(),
                    success_url: `${frontendUrl}/payment/result?order_id=${placedOrder._id}&session_id={CHECKOUT_SESSION_ID}`,
                    cancel_url: `${frontendUrl}/payment/result?order_id=${placedOrder._id}&cancelled=1`
                }, { idempotencyKey: `hungerpoint-order-${placedOrder._id}` });
                placedOrder = await orderModel.findByIdAndUpdate(
                    placedOrder._id,
                    { stripeSessionId: checkoutSession.id },
                    { new: true },
                );
                return res.json({
                    success: true,
                    checkoutRequired: true,
                    checkoutUrl: checkoutSession.url,
                    order: placedOrder
                });
            } catch (error) {
                console.error("Unable to create Stripe Checkout session:", error);
                await releaseOrder(placedOrder._id, true);
                return res.status(503).json({
                    success: false,
                    message: "Secure checkout could not be started. Your cart has been restored; please try again."
                });
            }
        }

        res.json({ success: true, message: "Order placed successfully!", order: placedOrder });
    } catch (error) {
        if (error.status) {
            return res.status(error.status).json({ success: false, message: error.message });
        }
        if (isReplicaSetRequiredError(error)) {
            return res.status(503).json({ success: false, message: replicaSetRequiredMessage });
        }
        console.error(error);
        res.status(500).json({ success: false, message: "Unable to place order." });
    } finally {
        if (session) await session.endSession();
    }
}

const getAllOrders = async (req, res) => {
    try {
        const orders = await orderModel.find({}).sort({ date: -1 });
        res.json({ success: true, orders });
    } catch (error) {
        console.error(error);
        res.status(500).json({ success: false, message: "Unable to fetch orders." });
    }
};

const updateOrderStatus = async (req, res) => {
    let session;
    try {
        const transitions = {
            "Food Processing": ["Confirmed", "Preparing"],
            "Confirmed": ["Preparing"],
            "Preparing": ["Out for Delivery"],
            "Out for Delivery": ["Delivered"],
            "Delivered": [],
            "Payment Pending": [],
            "Cancellation Pending": [],
            "Cancelled": []
        };
        const { orderId, status } = req.body;
        if (!Object.values(transitions).flat().includes(status)) {
            return res.status(400).json({ success: false, message: "Invalid order status." });
        }
        session = await mongoose.startSession();
        let updatedOrder;
        await session.withTransaction(async () => {
            const order = await orderModel.findById(orderId).session(session);
            if (!order) throw requestError(404, "Order not found.");
            if (status === order.status) {
                updatedOrder = order;
                return;
            }
            if (!transitions[order.status]?.includes(status)) {
                throw requestError(409, `Cannot move an order from ${order.status} to ${status}.`);
            }
            if (order.paymentMethod === "card" && order.paymentStatus !== "paid") {
                throw requestError(409, "A card order must be paid before it can be processed.");
            }
            order.status = status;
            if (status === "Delivered" && order.paymentMethod === "cod") {
                order.payment = true;
                order.paymentStatus = "paid";
            }
            await order.save({ session });
            updatedOrder = order;
        });
        res.json({ success: true, order: updatedOrder });
    } catch (error) {
        if (error.status) {
            return res.status(error.status).json({ success: false, message: error.message });
        }
        if (isReplicaSetRequiredError(error)) {
            return res.status(503).json({ success: false, message: replicaSetRequiredMessage });
        }
        console.error(error);
        res.status(500).json({ success: false, message: "Unable to update order." });
    } finally {
        if (session) await session.endSession();
    }
};

const getOrderById = async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.orderId)) {
            return res.status(400).json({ success: false, message: "Invalid order ID." });
        }
        const [user, savedOrder] = await Promise.all([
            userModel.findById(req.body.userId).select("role"),
            orderModel.findById(req.params.orderId)
        ]);
        if (!user) return res.status(404).json({ success: false, message: "User not found." });
        if (!savedOrder || (savedOrder.userId !== user._id.toString() && user.role !== "admin")) {
            return res.status(404).json({ success: false, message: "Order not found." });
        }
        let order = savedOrder;
        if (order.paymentStatus === "pending" && order.stripeSessionId) {
            const stripe = getStripe();
            if (stripe) {
                const checkoutSession = await stripe.checkout.sessions.retrieve(order.stripeSessionId);
                if (checkoutSession.payment_status === "paid") {
                    const paymentIntentId = typeof checkoutSession.payment_intent === "string"
                        ? checkoutSession.payment_intent
                        : checkoutSession.payment_intent?.id;
                    await orderModel.updateOne(
                        { _id: order._id, paymentStatus: "pending", status: "Payment Pending" },
                        {
                            $set: {
                                paymentStatus: "paid",
                                payment: true,
                                paymentIntentId,
                                status: "Food Processing"
                            }
                        },
                    );
                    order = await orderModel.findById(order._id);
                } else if (checkoutSession.status === "expired") {
                    await releaseOrder(order._id, true);
                    order = await orderModel.findById(order._id);
                }
            }
        }
        res.json({ success: true, order });
    } catch (error) {
        if (isReplicaSetRequiredError(error)) {
            return res.status(503).json({ success: false, message: replicaSetRequiredMessage });
        }
        console.error(error);
        res.status(500).json({ success: false, message: "Unable to fetch order details." });
    }
};

const cancelOrder = async (req, res) => {
    let session;
    let orderId;
    let previousStatus;
    let refundCompleted = false;
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.orderId)) {
            return res.status(400).json({ success: false, message: "Invalid order ID." });
        }
        orderId = req.params.orderId;
        const [order, user] = await Promise.all([
            orderModel.findById(orderId),
            userModel.findById(req.body.userId).select("role")
        ]);
        if (!user) throw requestError(401, "User not found.");
        if (!order || (order.userId !== req.body.userId && user.role !== "admin")) {
            throw requestError(404, "Order not found.");
        }
        if (order.status === "Delivered") throw requestError(409, "A delivered order cannot be cancelled.");
        if (order.status === "Out for Delivery") {
            throw requestError(409, "An order that is out for delivery can no longer be cancelled.");
        }
        if (order.status === "Cancelled") throw requestError(409, "This order is already cancelled.");
        previousStatus = order.status;

        let stripe = null;
        if (order.paymentMethod === "card" &&
            ["pending", "paid"].includes(order.paymentStatus)) {
            stripe = getStripe();
            if (!stripe || !order.stripeSessionId) {
                throw requestError(503, "Stripe is required to safely cancel this card order.");
            }
        }

        const claimedOrder = order.status === "Cancellation Pending"
            ? order
            : await orderModel.findOneAndUpdate(
                { _id: orderId, status: order.status, paymentStatus: order.paymentStatus },
                { $set: { status: "Cancellation Pending" } },
                { new: true },
            );
        if (!claimedOrder) throw requestError(409, "Order status changed. Refresh and try again.");

        let paymentIntentId = claimedOrder.paymentIntentId;
        if (claimedOrder.paymentStatus === "pending" && stripe) {
            let checkoutSession = await stripe.checkout.sessions.retrieve(claimedOrder.stripeSessionId);
            if (checkoutSession.payment_status === "paid") {
                paymentIntentId = typeof checkoutSession.payment_intent === "string"
                    ? checkoutSession.payment_intent
                    : checkoutSession.payment_intent?.id;
                await orderModel.updateOne(
                    { _id: orderId, status: "Cancellation Pending", paymentStatus: "pending" },
                    { $set: { paymentStatus: "paid", payment: true, paymentIntentId } },
                );
            } else if (checkoutSession.status === "open") {
                try {
                    await stripe.checkout.sessions.expire(claimedOrder.stripeSessionId);
                } catch (error) {
                    checkoutSession = await stripe.checkout.sessions.retrieve(claimedOrder.stripeSessionId);
                    if (checkoutSession.payment_status !== "paid" && checkoutSession.status !== "expired") {
                        throw error;
                    }
                    if (checkoutSession.payment_status === "paid") {
                        paymentIntentId = typeof checkoutSession.payment_intent === "string"
                            ? checkoutSession.payment_intent
                            : checkoutSession.payment_intent?.id;
                        await orderModel.updateOne(
                            { _id: orderId, status: "Cancellation Pending", paymentStatus: "pending" },
                            { $set: { paymentStatus: "paid", payment: true, paymentIntentId } },
                        );
                    }
                }
            }
        }

        const latestOrder = await orderModel.findById(orderId);
        const restoreCart = ["pending", "unpaid", "failed"].includes(latestOrder?.paymentStatus);
        if (latestOrder?.paymentStatus === "paid" && latestOrder.paymentMethod === "card") {
            if (!stripe || !paymentIntentId) {
                throw requestError(409, "This payment cannot be refunded automatically. Contact support.");
            }
            await stripe.refunds.create(
                { payment_intent: paymentIntentId, reason: "requested_by_customer" },
                { idempotencyKey: `hungerpoint-refund-${orderId}` },
            );
            refundCompleted = true;
        }

        session = await mongoose.startSession();
        let updatedOrder;
        await session.withTransaction(async () => {
            const order = await orderModel.findById(orderId).session(session);
            if (!order) throw requestError(404, "Order not found.");
            if (order.status === "Cancelled") throw requestError(409, "This order is already cancelled.");
            if (order.status !== "Cancellation Pending") {
                throw requestError(409, "Order status changed. Refresh and try again.");
            }
            for (const item of order.items || []) {
                const itemId = item._id?.toString();
                const quantity = Number(item.quantity ?? item.qty ?? 0);
                if (itemId && mongoose.Types.ObjectId.isValid(itemId) && quantity > 0) {
                    await foodModel.updateOne(
                        { _id: itemId },
                        { $inc: { stock: quantity } },
                        { session },
                    );
                    if (restoreCart) {
                        await userModel.updateOne(
                            { _id: order.userId },
                            { $inc: { [`cartData.${itemId}`]: quantity } },
                            { session },
                        );
                    }
                }
            }
            order.payment = false;
            if (refundCompleted || order.paymentStatus === "refunded") {
                order.paymentStatus = "refunded";
            } else if (order.paymentStatus === "pending") {
                order.paymentStatus = "failed";
            }
            order.status = "Cancelled";
            await order.save({ session });
            updatedOrder = order;
        });
        res.json({ success: true, message: "Order cancelled successfully.", order: updatedOrder });
    } catch (error) {
        try {
            if (orderId) {
                if (refundCompleted) {
                    await orderModel.updateOne(
                        { _id: orderId, status: "Cancellation Pending" },
                        { $set: { payment: false, paymentStatus: "refunded" } },
                    );
                } else if (previousStatus) {
                    await orderModel.updateOne(
                        { _id: orderId, status: "Cancellation Pending" },
                        { $set: { status: previousStatus } },
                    );
                }
            }
        } catch (cleanupError) {
            console.error("Unable to restore order state after cancellation failed:", cleanupError);
        }
        if (error.status) {
            return res.status(error.status).json({ success: false, message: error.message });
        }
        if (isReplicaSetRequiredError(error)) {
            return res.status(503).json({ success: false, message: replicaSetRequiredMessage });
        }
        console.error(error);
        res.status(500).json({ success: false, message: "Unable to cancel order." });
    } finally {
        if (session) await session.endSession();
    }
};

const getAnalytics = async (req, res) => {
    try {
        const orders = await orderModel.find({}).lean();
        const revenue = orders
            .filter(order => order.paymentStatus === "paid" && order.status !== "Cancelled")
            .reduce((total, order) => total + Number(order.amount || 0), 0);
        const customers = new Set(orders.map(order => order.userId)).size;
        const activeOrders = orders.filter(order => !["Delivered", "Cancelled"].includes(order.status)).length;
        const deliveredOrders = orders.filter(order => order.status === "Delivered").length;
        const foodCounts = {};
        orders.filter(order => order.status !== "Cancelled").forEach(order => {
            (order.items || []).forEach(item => {
                const name = item.name || "Unknown";
                foodCounts[name] = (foodCounts[name] || 0) + Number(item.quantity || 1);
            });
        });
        const topFoods = Object.entries(foodCounts)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 5)
            .map(([name, count]) => ({ name, count }));
        res.json({
            success: true,
            analytics: { revenue, customers, activeOrders, deliveredOrders, totalOrders: orders.length, topFoods }
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ success: false, message: "Unable to load analytics." });
    }
};

const stripeWebhook = async (req, res) => {
    const stripe = getStripe();
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!stripe || !webhookSecret) {
        return res.status(503).json({ success: false, message: "Stripe webhook is not configured." });
    }

    let event;
    try {
        event = stripe.webhooks.constructEvent(
            req.body,
            req.headers["stripe-signature"],
            webhookSecret,
        );
    } catch (error) {
        console.error("Invalid Stripe webhook signature:", error.message);
        return res.status(400).json({ success: false, message: "Invalid webhook signature." });
    }

    try {
        const checkoutSession = event.data.object;
        const orderId = checkoutSession.metadata?.orderId;
        if (!orderId || !mongoose.Types.ObjectId.isValid(orderId)) {
            return res.status(400).json({ success: false, message: "Webhook order reference is invalid." });
        }

        if (event.type === "checkout.session.completed" && checkoutSession.payment_status === "paid") {
            const paymentIntentId = typeof checkoutSession.payment_intent === "string"
                ? checkoutSession.payment_intent
                : checkoutSession.payment_intent?.id;
            await orderModel.updateOne(
                {
                    _id: orderId,
                    stripeSessionId: checkoutSession.id,
                    status: "Payment Pending",
                    paymentStatus: "pending"
                },
                {
                    $set: {
                        payment: true,
                        paymentStatus: "paid",
                        paymentIntentId,
                        status: "Food Processing"
                    }
                },
            );
        } else if (
            event.type === "checkout.session.expired" ||
            event.type === "checkout.session.async_payment_failed"
        ) {
            await releaseOrder(orderId, true);
        }

        res.json({ received: true });
    } catch (error) {
        console.error("Unable to process Stripe webhook:", error);
        if (isReplicaSetRequiredError(error)) {
            return res.status(503).json({ success: false, message: replicaSetRequiredMessage });
        }
        res.status(500).json({ success: false, message: "Webhook processing failed." });
    }
};

export { placeOrder, getAllOrders, updateOrderStatus, getOrderById, cancelOrder, getAnalytics, stripeWebhook };