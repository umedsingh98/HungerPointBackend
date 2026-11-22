process.env.MONGO_URI = "mongodb://127.0.0.1:27017/hungerpoint_contact_local";
process.env.FRONTEND_URL = "http://localhost:5173";
process.env.PORT = "4001";

await import("../index.js");
