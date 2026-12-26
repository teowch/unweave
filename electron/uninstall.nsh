# The one-click uninstaller sets Silent after its own confirmation. Check
# the original command line so explicit /S and upgrades stay noninteractive.
# Electron derives the profile name from package.json, independently of the installer title.
!macro customUnInstall
  ${IfNot} ${isUpdated}
    ClearErrors
    ${GetParameters} $R0
    ${GetOptions} $R0 "/S" $R1
    ${If} ${Errors}
      ClearErrors
      SetShellVarContext current
      IfFileExists "$APPDATA\${APP_PACKAGE_NAME}\*.*" 0 uw_keep
      MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "Delete all Unweave Studio data from this account?$\r$\n$\r$\nYes permanently deletes your song library, saved mixes, settings, models and audio engines.$\r$\n$\r$\nNo keeps them for the next installation. Your original files outside the library are unaffected." IDNO uw_keep
      MessageBox MB_YESNO|MB_ICONEXCLAMATION|MB_DEFBUTTON2 "Permanently delete the library and all other Unweave Studio data? This cannot be undone." IDNO uw_keep
      nsExec::ExecToStack '"$INSTDIR\resources\python\python.exe" -I -B "$INSTDIR\resources\backend\remove_profile.py" "$APPDATA\${APP_PACKAGE_NAME}"'
      Pop $R2
      Pop $R3
      ${If} $R2 != 0
        MessageBox MB_OK|MB_ICONEXCLAMATION "Some data could not be removed. Check $APPDATA\${APP_PACKAGE_NAME} after uninstalling."
      ${EndIf}
      uw_keep:
    ${EndIf}
    ClearErrors
  ${EndIf}
!macroend
