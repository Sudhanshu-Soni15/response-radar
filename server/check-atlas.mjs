import "dotenv/config";
import mongoose from "mongoose";

const uri = process.env.MONGODB_URI;

if (!uri) {
  console.log("ERROR: MONGODB_URI is missing from server/.env");
  process.exit(1);
}

if (/<[^>]+>|YOUR_USERNAME|YOUR_PASSWORD|db_password/i.test(uri)) {
  console.log("ERROR: Replace the connection string placeholders.");
  process.exit(1);
}

try {
  const connection = await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10000,
  });

  console.log("SUCCESS: MongoDB Atlas connected.");
  console.log("Database:", connection.connection.name);

  await mongoose.disconnect();
} catch (error) {
  console.log("MongoDB connection failed.");
  console.log("Error type:", error.name);
  if (error.code) console.log("Error code:", error.code);

  // Avoid accidentally printing credentials.
  let message = error.message || String(error);
  message = message.replace(uri, "[REDACTED CONNECTION STRING]");

  console.log("Details:", message);
  process.exitCode = 1;
}