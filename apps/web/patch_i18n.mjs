import fs from 'fs';
import path from 'path';

const filePath = 'd:/inhouse/inhouse/apps/web/src/i18n/messages/en.json';
const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));

// Add receiveError
data.receiveError = {
    "dropped": "Connection Dropped",
    "fatalError": "A fatal error occurred while trying to receive the file.",
    "retry": "Retry Connection"
};

// Add receive
data.receive = {
    "title": "Receive File",
    "monitor": "Monitor",
    "secureInfo": "Secure end-to-end peer-to-peer file transfer in progress.",
    "shareCode": "Share your receiver code and keep this tab open for incoming transfers.",
    "tunnelSecurity": "Tunnel Security",
    "e2e": "End-to-end encrypted",
    "connectionHealth": "Connection Health",
    "incomingQueue": "Incoming Queue",
    "state": "State: ",
    "waitingForSender": "Waiting for Sender",
    "keepOpen": "Keep this screen open while the sender connects.",
    "retryConnection": "Retry Connection",
    "enableCompatibility": "Enable Compatibility Mode",
    "transferCancelled": "Transfer Cancelled",
    "readyForNew": "Ready for New Transfer",
    "connectionDetails": "Connection Details",
    "receiverReady": "Receiver ready",
    "initializingEndpoint": "Initializing endpoint",
    "readyForSender": "Ready for sender",
    "initializing": "Initializing",
    "cancelled": "Cancelled",
    "liveDiagnostics": "Live Diagnostics",
    "connected": "Connected",
    "receiver": "Receiver"
};

// Add saved
data.saved = {
    "startNew": "Start New Send",
    "confirm": "Confirm",
    "cancel": "Cancel",
    "clearAll": "Clear All",
    "peer": "Peer",
    "status": "Status",
    "savedAt": "Saved At",
    "actions": "Actions"
};

// Add sendError
data.sendError = {
    "failed": "Transfer Setup Failed",
    "retry": "Retry Setup"
};

// Add send
data.send = {
    "sendFile": "Send File",
    "dropFile": "Drop a file, add a receiver code, and start an encrypted transfer.",
    "updatePending": "Update pending",
    "connectionDetails": "Connection Details",
    "processing": "Processing...",
    "readingFiles": "Reading files from folder",
    "compressing": "Compressing...",
    "preparing": "Preparing your files for transfer",
    "cancel": "Cancel",
    "connecting": "Connecting...",
    "establishing": "Establishing peer-to-peer connection",
    "waitingForReceiver": "Waiting for Receiver",
    "fileOfferSent": "File offer sent to peer",
    "waitingFor": "Waiting for ",
    "cancelOffer": "Cancel Offer",
    "sender": "Sender",
    "monitor": "Monitor",
    "secureInfo": "Secure end-to-end peer-to-peer file transfer in progress.",
    "transferCancelled": "Transfer Cancelled",
    "readyForNew": "Ready for New Transfer",
    "preparingTransfer": "Preparing transfer...",
    "liveDiagnostics": "Live Diagnostics",
    "connected": "Connected",
    "cancelled": "Cancelled"
};

// Add settings
data.settings = {
    "configuration": "Configuration",
    "settings": "Settings",
    "customize": "Customize your profile and manage your HyperLink account.",
    "livePreview": "Live Preview",
    "displayName": "Display Name",
    "emailAddress": "Email Address",
    "avatarIcon": "Avatar Icon",
    "avatarColor": "Avatar Color",
    "soundEffects": "Sound Effects",
    "audioChimes": "Audio chimes",
    "notifications": "Notifications",
    "desktopAlerts": "Desktop alerts",
    "compatibilityMode": "Compatibility Mode",
    "forceRelay": "Force relay for strict firewalls",
    "reducedMotion": "Reduced Motion",
    "minimizeAnimation": "Minimize animation and transitions",
    "highContrast": "High Contrast",
    "boostContrast": "Boost text and boundary contrast",
    "signOut": "Sign Out",
    "permanentlyDelete": "Permanently delete your account and all data. This action",
    "cannotBeUndone": "cannot be undone",
    "privacyPolicy": "Privacy Policy",
    "deleteMyAccount": "Delete My Account",
    "deleteAccount": "Delete Account",
    "thisWill": "This will ",
    "permanentlyDeleteConfirm": "permanently delete",
    "type": "Type ",
    "deleteCode": "DELETE",
    "cancel": "Cancel"
};

// Add status
data.status = {
    "systemMonitor": "System Monitor",
    "system": "System",
    "status": "Status",
    "realTime": "Real-time monitoring of P2P infrastructure and services",
    "checking": "Checking network status...",
    "systemOffline": "System Offline",
    "unableToConnect": "Unable to connect to signaling server",
    "offline": "Offline",
    "allSystemsOperational": "All Systems Operational",
    "lastChecked": "Last checked: "
};

fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
console.log('Successfully patched en.json');
