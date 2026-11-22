import validator from "validator";
import contactMessageModel from "../models/contactMessageModel.js";

const allowedSubjects = [
  "General enquiry",
  "Order support",
  "Refund or cancellation",
  "Restaurant partnership",
  "Feedback",
];

export const createContactMessage = async (req, res) => {
  const body =
    req.body && typeof req.body === "object" && !Array.isArray(req.body)
      ? req.body
      : {};
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim() : "";
  const phone = typeof body.phone === "string" ? body.phone.trim() : "";
  const subject = typeof body.subject === "string" ? body.subject.trim() : "";
  const message = typeof body.message === "string" ? body.message.trim() : "";

  if (name.length < 2 || name.length > 100) {
    return res.status(400).json({
      success: false,
      message: "Name must be between 2 and 100 characters.",
    });
  }
  if (email.length > 254 || !validator.isEmail(email)) {
    return res
      .status(400)
      .json({ success: false, message: "Please enter a valid email address." });
  }
  if (phone.length > 30) {
    return res.status(400).json({
      success: false,
      message: "Phone number must be 30 characters or fewer.",
    });
  }
  if (!allowedSubjects.includes(subject)) {
    return res
      .status(400)
      .json({ success: false, message: "Please select a valid subject." });
  }
  if (message.length < 10 || message.length > 5000) {
    return res.status(400).json({
      success: false,
      message: "Message must be between 10 and 5000 characters.",
    });
  }

  try {
    await contactMessageModel.create({ name, email, phone, subject, message });
    return res.status(201).json({
      success: true,
      message: "Thank you! Your message has been received.",
    });
  } catch (error) {
    console.error("Failed to save contact message:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to send your message right now. Please try again.",
    });
  }
};

export const listContactMessages = async (req, res) => {
  try {
    const messages = await contactMessageModel
      .find({})
      .sort({ createdAt: -1 })
      .lean();
    res.json({ success: true, messages });
  } catch (error) {
    console.error("Failed to fetch contact messages:", error);
    res
      .status(500)
      .json({ success: false, message: "Unable to load contact messages." });
  }
};
