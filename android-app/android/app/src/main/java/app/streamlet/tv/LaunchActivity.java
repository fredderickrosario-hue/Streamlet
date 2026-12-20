package app.streamlet.tv;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;

/** What the app icon opens. The app itself (MainActivity) is single-task, and opening a single-task screen from the icon
 *  closes everything on top of it, a playing video included. This screen is what the icon opens instead: Android sees the
 *  app is already running and just brings it back as it was. When the app isn't running, it opens the app and goes away. */
public class LaunchActivity extends Activity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (isTaskRoot()) startActivity(new Intent(this, MainActivity.class));   // a fresh start: open the app
        finish();                                                                 // already open: back to whatever was on screen (the player too)
        overridePendingTransition(0, 0);
    }
}
