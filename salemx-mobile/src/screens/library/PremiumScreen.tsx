import {PaystackPremiumOptions} from '../../components/premium/PaystackPremiumOptions';
import {ActivityIndicator,Linking,Platform,Pressable,StyleSheet,Text,View} from 'react-native';
import {Screen} from '../../components/layout/Screen';
import {usePremium} from '../../context/PremiumContext';
import {useAuth} from '../../context/AuthContext';
import {colors} from '../../theme';
export function PremiumScreen(){const premium=usePremium();const auth=useAuth();const configured=premium.config?.enabled;return <Screen><Text style={styles.title}>Salemx Premium</Text><Text style={styles.copy}>Support the music you love with a monthly or annual subscription.</Text>
 <View style={styles.card}><Text style={styles.title}>{premium.active?'Premium active':'Listen without sponsored ads'}</Text><Text style={styles.copy}>Premium hides sponsored music, platform and podcast ads on Home. Artist discovery, playlists and listening parties remain available.</Text>{premium.status?.expires_at&&<Text style={styles.copy}>Access until {new Date(premium.status.expires_at).toLocaleDateString()}{premium.status.auto_renew?' · Renews automatically':' · Renewal off'}</Text>}</View>
 <Text style={styles.copy}>Offline downloads and exclusive releases are planned and are not included in this launch.</Text>
 {auth.status!=='authenticated'?<Text style={styles.copy}>Sign in to view or restore your subscription.</Text>:<>
 {!configured&&<Text style={styles.copy}>Plans are not on sale yet. Prices will appear here after they are configured in Google Play.</Text>}
 {Platform.OS!=='android'?<Text style={styles.copy}>Subscriptions are available through the Android app.</Text>:!premium.nativeAvailable&&<Text style={styles.copy}>Google Play billing requires the updated Android build installed through Google Play.</Text>}
 {(['monthly','annual'] as const).map(period=>{const id=period==='monthly'?premium.config?.monthly_product:premium.config?.annual_product;const product=premium.products.find(item=>item.id===id);return <View key={period} style={styles.card}><Text style={styles.title}>{period==='monthly'?'Monthly':'Annual'}</Text><Text style={styles.copy}>{product?.displayPrice??'Price not configured'}</Text><Pressable accessibilityRole="button" disabled={!configured||!product||!premium.nativeAvailable||premium.busy||premium.active} style={[styles.button,(!configured||!product||premium.active)&&{opacity:0.4}]} onPress={()=>{if(id)void premium.buy(id)}}><Text style={styles.accent}>Subscribe {period==='monthly'?'monthly':'annually'}</Text></Pressable></View>})}
 {premium.status?.provider==='paystack'&&<Text style={styles.copy}>Your Paystack pass was paid upfront. No automatic debit. Renew manually when you want another month or year.</Text>}
 <PaystackPremiumOptions />
 <Text style={styles.copy}>Google Play subscriptions renew automatically unless canceled in Google Play. The Google Play purchase screen shows your price, billing period and renewal terms before you confirm.</Text>
 <Pressable accessibilityRole="button" disabled={!premium.nativeAvailable||premium.busy} style={styles.button} onPress={()=>void premium.restore()}><Text style={styles.accent}>Restore purchases</Text></Pressable>
 {premium.status?.provider!=='paystack'&&<Pressable accessibilityRole="button" style={styles.button} onPress={()=>void Linking.openURL('https://play.google.com/store/account/subscriptions').catch(()=>{})}><Text style={styles.accent}>Manage or cancel in Google Play</Text></Pressable>}
 <Pressable accessibilityRole="button" disabled={premium.busy} style={styles.button} onPress={()=>void premium.refresh()}><Text style={styles.accent}>Refresh status</Text></Pressable>
 </>}{premium.busy&&<ActivityIndicator color={colors.primaryOrange}/>} {!!premium.error&&<Text accessibilityRole="alert" style={styles.error}>{premium.error}</Text>}
 </Screen>}
const styles=StyleSheet.create({title:{color:colors.textPrimary,fontSize:22,fontWeight:'800'},copy:{color:colors.textSecondary,lineHeight:21,marginVertical:8},card:{backgroundColor:colors.nightshade,padding:16,borderRadius:10,marginVertical:10},button:{backgroundColor:colors.surfaceElevated,borderRadius:10,padding:12,minHeight:44,justifyContent:'center',marginVertical:6},accent:{color:colors.primaryOrange,fontWeight:'700'},error:{color:colors.error}});
