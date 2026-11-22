import userModel from "../models/userModel.js";

const adminAuthMiddleware = async (req, res, next) => {
    try {
        const user = await userModel.findById(req.body.userId).select("role");
        if (!user) {
            return res.status(401).json({success: false, message: "Not Authorized"});
        }
        if (user.role !== "admin") {
            return res.status(403).json({success: false, message: "Admin access required"});
        }
        return next();
    } catch (error) {
        console.error(error);
        return res.status(500).json({success: false, message: "Unable to verify admin access"});
    }
};

export default adminAuthMiddleware;
