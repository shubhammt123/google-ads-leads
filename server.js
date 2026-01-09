const express = require("express");
const app = express();
const cors = require("cors");
const cookieParser = require("cookie-parser");
const { connectDB, sequelize } = require("./db/db");
const PORT = 5050;
const dotenv = require("dotenv");

dotenv.config();

app.use(cors({
  origin: "http://localhost:5173", 
  credentials: true
}));

// IMPORTANT: Body parser middleware for webhooks
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Trust proxy for correct IP in webhooks
app.set('trust proxy', true);

// const seedAdmin = require("./seeder/index")

// require("./models/user");
// require("./models/webhook");

// (async () => {
//   await connectDB();
//   await sequelize.sync();
//   await seedAdmin();
//   console.log("DB sync done");
// })();

// Routes
const adminRoute = require("./routes/auth.route");
app.use("/api/auth", adminRoute);

const userRoute = require("./routes/user.route");
app.use("/api/users", userRoute);

const webhookRoute = require("./routes/webhook.route");
// app.use("/api/web", webhookRoute);

// Google Ads Webhook Route (NEW)
// const googleAdsRoute = require("./routes/googleAds.route");
app.use("/api/google-ads", webhookRoute);

// Health check
app.get("/", (req, res) => {
  res.json({
    status: "Server running",
    timestamp: new Date().toISOString(),
    endpoints: {
      auth: "/api/auth",
      users: "/api/users",
      webhook: "/api/web",
      googleAds: "/api/google-ads"
    }
  });
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error('❌ Server Error:', err);
  res.status(500).json({
    success: false,
    message: 'Internal server error',
    error: process.env.NODE_ENV === 'development' ? err.message : undefined
  });
});

app.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
  console.log(`📍 Google Ads Webhook: http://localhost:${PORT}/api/google-ads/webhook`);
  console.log(`📊 View Leads: http://localhost:${PORT}/api/google-ads/leads`);
});