import jwt from "jsonwebtoken";

const authMiddleware = async (req, res, next) => {
  const { token } = req.headers;
  if (!token) {
    return res
      .status(401)
      .json({ success: false, message: "Not authorized please sign in" });
  }
  try {
    const token_decode = jwt.verify(token, process.env.JWT_SECRET);
    req.body = req.body || {};
    req.body.userId = token_decode.id;
    return next();
  } catch {
    return res
      .status(401)
      .json({ success: false, message: "Not Authorized Login Again" });
  }
};

export default authMiddleware;
