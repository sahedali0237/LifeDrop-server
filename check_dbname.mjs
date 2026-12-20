// Check database name from MONGODB_URI
import dotenv from 'dotenv';
dotenv.config();

const uri = process.env.MONGODB_URI;
console.log('MONGODB_URI:', uri);

const url = new URL(uri.replace('mongodb://', 'http://' + uri.split('@')[1].split('/')[0]));
// Actually let me just parse it simply

// Parse the database name from the URI
const dbNameMatch = uri.match(/\/([^/?]+)/);
if (dbNameMatch) {
  console.log('Database name segment:', dbNameMatch[1]);
  console.log('Database name with trailing slash check:', dbNameMatch[1].endsWith('/') ? 'HAS trailing slash' : 'NO trailing slash');
}

// Check what mongoose returns
import mongoose from 'mongoose';
await mongoose.connect(uri);
const db = mongoose.connection.db;
console.log('mongoose.databaseName:', db.databaseName);
console.log('Ends with /:', db.databaseName.endsWith('/'));

await mongoose.disconnect();
