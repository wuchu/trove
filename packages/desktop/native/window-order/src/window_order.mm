// macOS window ordering and frame animation for the chat sidecar.
// Exposed through N-API (ABI-stable, no electron-rebuild required).
#include <node_api.h>

#import <AppKit/AppKit.h>
#import <QuartzCore/QuartzCore.h>
#import <objc/message.h>

#include <algorithm>
#include <cmath>
#include <string>
#include <vector>

/**
 * Container for a glass region. Returning nil from hitTest keeps the material
 * fully click-through so input always lands on the web views above it.
 */
@interface BMRGlassContainer : NSView
@end

@implementation BMRGlassContainer
- (NSView*)hitTest:(NSPoint)point {
  (void)point;
  return nil;
}
@end

@interface BMROmniboxRow : NSObject
@property(nonatomic, copy) NSString* title;
@property(nonatomic, copy) NSString* subtitle;
@property(nonatomic, copy) NSString* kind;
@end

@implementation BMROmniboxRow
@end

static const CGFloat kOmniboxRowHeight = 42.0;
static const CGFloat kOmniboxPanelPadding = 4.0;

@interface BMROmniboxPanel : NSWindow
@end

@implementation BMROmniboxPanel
- (BOOL)canBecomeKeyWindow {
  return NO;
}
- (BOOL)canBecomeMainWindow {
  return NO;
}
@end

@interface BMROmniboxStripView : NSView
@property(nonatomic, strong) NSMutableArray<BMROmniboxRow*>* rows;
@property(nonatomic) NSInteger selectedIndex;
@property(nonatomic) NSInteger hoverIndex;
@property(nonatomic) NSInteger pressedIndex;
@property(nonatomic) NSUInteger fadeToken;
@property(nonatomic) CFTimeInterval frameAnimationUntil;
@property(nonatomic) CFTimeInterval lastFrameChangeAt;
@property(nonatomic, assign) void* tsFunction;
@property(nonatomic, weak) NSWindow* hostWindow;
@property(nonatomic, strong) NSWindow* panel;
@end

@implementation BMROmniboxStripView

- (instancetype)initWithFrame:(NSRect)frame {
  self = [super initWithFrame:frame];
  if (self) {
    _rows = [NSMutableArray array];
    _selectedIndex = -1;
    _hoverIndex = -1;
    _pressedIndex = -1;
    _fadeToken = 0;
    _frameAnimationUntil = 0;
    _lastFrameChangeAt = 0;
    self.wantsLayer = YES;
    self.layer.cornerRadius = 8;
    self.layer.masksToBounds = YES;
    self.layer.backgroundColor =
        [NSColor colorWithSRGBRed:0.12 green:0.12 blue:0.12 alpha:0.98].CGColor;
    self.layer.borderWidth = 1;
    self.layer.borderColor =
        [NSColor colorWithSRGBRed:0.28 green:0.28 blue:0.28 alpha:0.9].CGColor;
  }
  return self;
}

- (BOOL)isFlipped {
  return YES;
}

- (void)updateTrackingAreas {
  [super updateTrackingAreas];
  for (NSTrackingArea* area in [self trackingAreas]) {
    [self removeTrackingArea:area];
  }
  NSTrackingArea* area = [[NSTrackingArea alloc]
      initWithRect:self.bounds
           options:(NSTrackingMouseMoved | NSTrackingMouseEnteredAndExited |
                    NSTrackingActiveAlways | NSTrackingInVisibleRect)
             owner:self
          userInfo:nil];
  [self addTrackingArea:area];
}

- (NSInteger)rowAtPoint:(NSPoint)point {
  if (point.x < 0 || point.x > self.bounds.size.width) return -1;
  CGFloat relative = point.y - kOmniboxPanelPadding;
  if (relative < 0) return -1;
  NSInteger index = (NSInteger)floor(relative / kOmniboxRowHeight);
  if (index < 0 || index >= (NSInteger)self.rows.count) return -1;
  return index;
}

- (void)mouseMoved:(NSEvent*)event {
  NSPoint point = [self convertPoint:event.locationInWindow fromView:nil];
  NSInteger index = [self rowAtPoint:point];
  if (index != self.hoverIndex) {
    self.hoverIndex = index;
    [self setNeedsDisplay:YES];
  }
}

- (void)mouseExited:(NSEvent*)event {
  (void)event;
  if (self.hoverIndex != -1) {
    self.hoverIndex = -1;
    [self setNeedsDisplay:YES];
  }
}

- (void)mouseDragged:(NSEvent*)event {
  NSPoint point = [self convertPoint:event.locationInWindow fromView:nil];
  NSInteger index = [self rowAtPoint:point];
  if (index != self.hoverIndex) {
    self.hoverIndex = index;
    [self setNeedsDisplay:YES];
  }
}

- (void)mouseDown:(NSEvent*)event {
  NSPoint point = [self convertPoint:event.locationInWindow fromView:nil];
  NSInteger index = [self rowAtPoint:point];
  self.pressedIndex = index;
  self.hoverIndex = index;
  [self setNeedsDisplay:YES];
}

- (void)mouseUp:(NSEvent*)event {
  NSPoint point = [self convertPoint:event.locationInWindow fromView:nil];
  NSInteger released = [self rowAtPoint:point];
  NSInteger pressed = self.pressedIndex;
  self.pressedIndex = -1;
  [self setNeedsDisplay:YES];
  if (pressed < 0 || released != pressed) return;
  if (self.tsFunction != nullptr) {
    napi_call_threadsafe_function((napi_threadsafe_function)self.tsFunction,
                                  (void*)(intptr_t)(released + 1), napi_tsfn_nonblocking);
  }
}

- (void)drawRect:(NSRect)dirty {
  (void)dirty;
  NSMutableParagraphStyle* paragraph = [[NSMutableParagraphStyle alloc] init];
  paragraph.lineBreakMode = NSLineBreakByTruncatingTail;
  NSDictionary* titleAttrs = @{
    NSFontAttributeName : [NSFont systemFontOfSize:13],
    NSForegroundColorAttributeName : [NSColor colorWithWhite:0.95 alpha:1],
    NSParagraphStyleAttributeName : paragraph,
  };
  NSDictionary* subAttrs = @{
    NSFontAttributeName : [NSFont systemFontOfSize:11],
    NSForegroundColorAttributeName : [NSColor colorWithWhite:0.62 alpha:1],
    NSParagraphStyleAttributeName : paragraph,
  };
  CGFloat width = self.bounds.size.width;
  for (NSInteger i = 0; i < (NSInteger)self.rows.count; i++) {
    BMROmniboxRow* row = self.rows[(NSUInteger)i];
    NSRect rowRect = NSMakeRect(kOmniboxPanelPadding,
                                kOmniboxPanelPadding + i * kOmniboxRowHeight,
                                width - kOmniboxPanelPadding * 2,
                                kOmniboxRowHeight);
    if (i == self.pressedIndex || i == self.selectedIndex || i == self.hoverIndex) {
      CGFloat alpha = i == self.pressedIndex ? 0.22 : (i == self.selectedIndex ? 0.16 : 0.10);
      NSBezierPath* path = [NSBezierPath bezierPathWithRoundedRect:rowRect
                                                           xRadius:6
                                                           yRadius:6];
      [[NSColor colorWithWhite:1.0 alpha:alpha] setFill];
      [path fill];
    }
    CGFloat kindWidth = 0;
    if (row.kind.length > 0) {
      kindWidth = ceil([row.kind sizeWithAttributes:subAttrs].width);
      NSRect kindRect = NSMakeRect(width - kindWidth - 12,
                                   rowRect.origin.y + (kOmniboxRowHeight - 15) / 2.0,
                                   kindWidth, 15);
      [row.kind drawWithRect:kindRect
                     options:NSStringDrawingUsesLineFragmentOrigin
                  attributes:subAttrs];
    }
    CGFloat textWidth = width - kindWidth - 12 - 12 - 28;
    BOOL hasSubtitle = row.subtitle.length > 0;
    CGFloat textTop = hasSubtitle ? rowRect.origin.y + 6 : rowRect.origin.y + 12;
    NSRect titleRect = NSMakeRect(12, textTop, textWidth, 17);
    [row.title drawWithRect:titleRect
                    options:NSStringDrawingUsesLineFragmentOrigin
                 attributes:titleAttrs];
    if (hasSubtitle) {
      NSRect subtitleRect = NSMakeRect(12, rowRect.origin.y + 23, textWidth, 15);
      [row.subtitle drawWithRect:subtitleRect
                         options:NSStringDrawingUsesLineFragmentOrigin
                      attributes:subAttrs];
    }
  }
}

@end

namespace {

NSMutableDictionary<NSNumber*, NSView*>* gRegionContainers;
NSMutableDictionary<NSNumber*, NSView*>* gRegionEffects;
NSMutableDictionary<NSNumber*, NSView*>* gRegionTints;
NSMutableDictionary<NSNumber*, NSValue*>* gRegionFrames;
NSMutableDictionary<NSNumber*, NSValue*>* gRegionWindows;
int32_t gNextRegionId = 1;

void ensureRegionRegistry() {
  if (gRegionContainers != nil) return;
  gRegionContainers = [NSMutableDictionary dictionary];
  gRegionEffects = [NSMutableDictionary dictionary];
  gRegionTints = [NSMutableDictionary dictionary];
  gRegionFrames = [NSMutableDictionary dictionary];
  gRegionWindows = [NSMutableDictionary dictionary];
}

void runOnMain(dispatch_block_t block) {
  if ([NSThread isMainThread]) {
    block();
  } else {
    dispatch_sync(dispatch_get_main_queue(), block);
  }
}

NSWindow* windowFromHandle(napi_env env, napi_value value) {
  napi_valuetype type = napi_undefined;
  if (napi_typeof(env, value, &type) != napi_ok) return nil;
  void* ptr = nullptr;
  if (type == napi_external) {
    if (napi_get_value_external(env, value, &ptr) != napi_ok) return nil;
  } else {
    bool isBuffer = false;
    if (napi_is_buffer(env, value, &isBuffer) != napi_ok || !isBuffer) return nil;
    void* data = nullptr;
    size_t length = 0;
    if (napi_get_buffer_info(env, value, &data, &length) != napi_ok || length < sizeof(void*)) {
      return nil;
    }
    ptr = *reinterpret_cast<void**>(data);
  }
  if (ptr == nullptr) return nil;
  // Electron returns an NSView* on macOS; the owning window backs child ordering.
  NSView* view = (__bridge NSView*)ptr;
  return view.window;
}

bool readNumber(napi_env env, napi_value object, const char* key, double* out) {
  napi_value value = nullptr;
  if (napi_get_named_property(env, object, key, &value) != napi_ok) return false;
  return napi_get_value_double(env, value, out) == napi_ok;
}

bool readRect(napi_env env, napi_value value, NSRect* out) {
  double x = 0;
  double y = 0;
  double width = 0;
  double height = 0;
  if (!readNumber(env, value, "x", &x)) return false;
  if (!readNumber(env, value, "y", &y)) return false;
  if (!readNumber(env, value, "width", &width)) return false;
  if (!readNumber(env, value, "height", &height)) return false;

  // Electron rects are top-left origin in global screen space; AppKit frames are
  // bottom-left origin relative to the primary display.
  NSScreen* primary = [[NSScreen screens] firstObject];
  CGFloat screenHeight = primary != nil ? primary.frame.size.height : 0;
  out->origin.x = x;
  out->origin.y = screenHeight - (y + height);
  out->size.width = width;
  out->size.height = height;
  return true;
}

napi_value makeBoolean(napi_env env, bool value) {
  napi_value result = nullptr;
  napi_get_boolean(env, value, &result);
  return result;
}

napi_value fail(napi_env env, const char* message) {
  napi_throw_error(env, nullptr, message);
  return nullptr;
}

bool readOptionalNumber(napi_env env, napi_value object, const char* key, double* out) {
  napi_value value = nullptr;
  if (napi_get_named_property(env, object, key, &value) != napi_ok) return false;
  napi_valuetype type = napi_undefined;
  if (napi_typeof(env, value, &type) != napi_ok || type != napi_number) return false;
  return napi_get_value_double(env, value, out) == napi_ok;
}

bool readOptionalString(napi_env env, napi_value object, const char* key, std::string* out) {
  napi_value value = nullptr;
  if (napi_get_named_property(env, object, key, &value) != napi_ok) return false;
  napi_valuetype type = napi_undefined;
  if (napi_typeof(env, value, &type) != napi_ok || type != napi_string) return false;
  size_t length = 0;
  if (napi_get_value_string_utf8(env, value, nullptr, 0, &length) != napi_ok) return false;
  std::vector<char> buffer(length + 1, '\0');
  size_t written = 0;
  if (napi_get_value_string_utf8(env, value, buffer.data(), buffer.size(), &written) != napi_ok) {
    return false;
  }
  out->assign(buffer.data(), written);
  return true;
}

/** Region rects are content-view coordinates (top-left origin), not screen. */
bool readContentRect(napi_env env, napi_value value, NSRect* out) {
  double x = 0;
  double y = 0;
  double width = 0;
  double height = 0;
  if (!readNumber(env, value, "x", &x)) return false;
  if (!readNumber(env, value, "y", &y)) return false;
  if (!readNumber(env, value, "width", &width)) return false;
  if (!readNumber(env, value, "height", &height)) return false;
  if (!std::isfinite(x) || !std::isfinite(y) || !std::isfinite(width) ||
      !std::isfinite(height)) {
    return false;
  }
  out->origin.x = x;
  out->origin.y = y;
  out->size.width = std::max(0.0, width);
  out->size.height = std::max(0.0, height);
  return true;
}

NSColor* colorFromHex(NSString* hex, CGFloat alpha) {
  NSString* cleaned = [hex stringByReplacingOccurrencesOfString:@"#" withString:@""];
  if (cleaned.length != 6 && cleaned.length != 8) return nil;
  unsigned long long value = 0;
  NSScanner* scanner = [NSScanner scannerWithString:cleaned];
  if (![scanner scanHexLongLong:&value]) return nil;
  CGFloat red = 0;
  CGFloat green = 0;
  CGFloat blue = 0;
  if (cleaned.length == 8) {
    red = ((value >> 24) & 0xFF) / 255.0;
    green = ((value >> 16) & 0xFF) / 255.0;
    blue = ((value >> 8) & 0xFF) / 255.0;
    alpha *= ((value & 0xFF) / 255.0);
  } else {
    red = ((value >> 16) & 0xFF) / 255.0;
    green = ((value >> 8) & 0xFF) / 255.0;
    blue = (value & 0xFF) / 255.0;
  }
  return [NSColor colorWithSRGBRed:red green:green blue:blue alpha:alpha];
}

/** Flip a top-left content rect into the content view's coordinate space. */
NSRect frameInContentView(NSView* content, NSRect contentRect) {
  if (content == nil) return contentRect;
  if (content.isFlipped) return contentRect;
  CGFloat height = content.bounds.size.height;
  return NSMakeRect(contentRect.origin.x, height - contentRect.origin.y - contentRect.size.height,
                    contentRect.size.width, contentRect.size.height);
}

NSView* createGlassEffectView() {
  Class glassClass = NSClassFromString(@"NSGlassEffectView");
  if (glassClass != Nil) {
    NSView* effect = [[glassClass alloc] initWithFrame:NSZeroRect];
    if (effect != nil) return effect;
  }
  NSVisualEffectView* fallback = [[NSVisualEffectView alloc] initWithFrame:NSZeroRect];
  fallback.material = NSVisualEffectMaterialUnderWindowBackground;
  fallback.blendingMode = NSVisualEffectBlendingModeBehindWindow;
  fallback.state = NSVisualEffectStateFollowsWindowActiveState;
  return fallback;
}

void applyEffectOptions(NSNumber* key, CGFloat cornerRadius, NSString* tint, CGFloat tintAlpha,
                        NSString* style) {
  NSView* effect = gRegionEffects[key];
  NSView* container = gRegionContainers[key];
  if (effect == nil || container == nil) return;

  // NSGlassEffectViewStyleClear keeps the desktop readable through the chrome;
  // NSVisualEffectView has no matching property and ignores this.
  if ([effect respondsToSelector:NSSelectorFromString(@"setStyle:")]) {
    NSInteger styleValue = [style isEqualToString:@"clear"] ? 1 : 0;
    [effect setValue:@(styleValue) forKey:@"style"];
  }

  if (cornerRadius > 0) {
    container.wantsLayer = YES;
    container.layer.cornerRadius = cornerRadius;
    container.layer.masksToBounds = YES;
  } else {
    container.layer.cornerRadius = 0;
    container.layer.masksToBounds = NO;
  }
  if ([effect respondsToSelector:NSSelectorFromString(@"setCornerRadius:")]) {
    [effect setValue:@(cornerRadius) forKey:@"cornerRadius"];
  }

  NSColor* color = tint.length > 0 ? colorFromHex(tint, tintAlpha) : nil;
  BOOL appliedTint = NO;
  if (color != nil && [effect respondsToSelector:NSSelectorFromString(@"setTintColor:")]) {
    [effect setValue:color forKey:@"tintColor"];
    appliedTint = YES;
  }

  NSView* tintView = gRegionTints[key];
  if (color != nil && !appliedTint) {
    if (tintView == nil) {
      tintView = [[NSView alloc] initWithFrame:container.bounds];
      tintView.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
      tintView.wantsLayer = YES;
      [container addSubview:tintView];
      gRegionTints[key] = tintView;
    }
    tintView.hidden = NO;
    tintView.layer.backgroundColor = color.CGColor;
  } else if (tintView != nil) {
    tintView.hidden = YES;
  }
}

void applyRegionFrame(NSNumber* key) {
  NSView* container = gRegionContainers[key];
  NSValue* frameValue = gRegionFrames[key];
  NSValue* windowValue = gRegionWindows[key];
  if (container == nil || frameValue == nil || windowValue == nil) return;
  NSWindow* window = (__bridge NSWindow*)windowValue.pointerValue;
  if (window == nil) return;
  NSRect rect;
  [frameValue getValue:&rect];
  container.frame = frameInContentView(window.contentView, rect);
}

void removeRegionById(NSNumber* key) {
  NSView* container = gRegionContainers[key];
  if (container != nil) [container removeFromSuperview];
  [gRegionContainers removeObjectForKey:key];
  [gRegionEffects removeObjectForKey:key];
  [gRegionTints removeObjectForKey:key];
  [gRegionFrames removeObjectForKey:key];
  [gRegionWindows removeObjectForKey:key];
}

napi_value IsGlassSupported(napi_env env, napi_callback_info info) {
  (void)info;
  return makeBoolean(env, NSClassFromString(@"NSGlassEffectView") != Nil);
}

napi_value IsReduceTransparencyEnabled(napi_env env, napi_callback_info info) {
  (void)info;
  return makeBoolean(env, [[NSWorkspace sharedWorkspace] accessibilityDisplayShouldReduceTransparency]);
}

napi_value AddRegion(napi_env env, napi_callback_info info) {
  size_t argc = 3;
  napi_value args[3];
  if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc < 3) {
    return fail(env, "addRegion(window, rect, options) expects three arguments");
  }
  NSWindow* window = windowFromHandle(env, args[0]);
  if (window == nil) return fail(env, "invalid NSWindow handle");
  NSRect rect;
  if (!readContentRect(env, args[1], &rect)) return fail(env, "invalid region rect");

  double cornerRadius = 0;
  double tintAlpha = 0.2;
  std::string tint;
  std::string style;
  readOptionalNumber(env, args[2], "cornerRadius", &cornerRadius);
  readOptionalNumber(env, args[2], "tintAlpha", &tintAlpha);
  readOptionalString(env, args[2], "tint", &tint);
  readOptionalString(env, args[2], "style", &style);
  cornerRadius = std::max(0.0, cornerRadius);
  tintAlpha = std::min(1.0, std::max(0.0, tintAlpha));

  ensureRegionRegistry();
  NSNumber* key = @(gNextRegionId++);
  NSString* tintString = tint.empty() ? nil : [NSString stringWithUTF8String:tint.c_str()];
  NSString* styleString = style.empty() ? @"regular" : [NSString stringWithUTF8String:style.c_str()];

  runOnMain(^{
    NSView* content = window.contentView;
    if (content == nil) return;
    BMRGlassContainer* container = [[BMRGlassContainer alloc] initWithFrame:NSZeroRect];
    container.wantsLayer = YES;
    NSView* effect = createGlassEffectView();
    effect.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
    [container addSubview:effect];
    if ([effect respondsToSelector:NSSelectorFromString(@"setTintColor:")] && tintString != nil) {
      NSColor* color = colorFromHex(tintString, tintAlpha);
      if (color != nil) [effect setValue:color forKey:@"tintColor"];
    }
    // Behind every web view; the transparent chrome canvas lets it show through.
    [content addSubview:container positioned:NSWindowBelow relativeTo:nil];

    gRegionContainers[key] = container;
    gRegionEffects[key] = effect;
    gRegionFrames[key] = [NSValue valueWithRect:rect];
    gRegionWindows[key] = [NSValue valueWithPointer:(__bridge void*)window];
    applyEffectOptions(key, cornerRadius, tintString ?: @"", tintAlpha, styleString);
    applyRegionFrame(key);
  });

  napi_value result = nullptr;
  napi_create_int32(env, key.intValue, &result);
  return result;
}

napi_value SetRegionFrame(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value args[2];
  if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc < 2) {
    return fail(env, "setRegionFrame(id, rect) expects two arguments");
  }
  int32_t regionId = 0;
  if (napi_get_value_int32(env, args[0], &regionId) != napi_ok) {
    return fail(env, "invalid region id");
  }
  NSRect rect;
  if (!readContentRect(env, args[1], &rect)) return fail(env, "invalid region rect");

  ensureRegionRegistry();
  NSNumber* key = @(regionId);
  if (gRegionContainers[key] == nil) return makeBoolean(env, false);
  gRegionFrames[key] = [NSValue valueWithRect:rect];
  runOnMain(^{
    applyRegionFrame(key);
  });
  return makeBoolean(env, true);
}

napi_value SetRegionOptions(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value args[2];
  if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc < 2) {
    return fail(env, "setRegionOptions(id, options) expects two arguments");
  }
  int32_t regionId = 0;
  if (napi_get_value_int32(env, args[0], &regionId) != napi_ok) {
    return fail(env, "invalid region id");
  }
  double cornerRadius = 0;
  double tintAlpha = 0.2;
  std::string tint;
  std::string style;
  readOptionalNumber(env, args[1], "cornerRadius", &cornerRadius);
  readOptionalNumber(env, args[1], "tintAlpha", &tintAlpha);
  readOptionalString(env, args[1], "tint", &tint);
  readOptionalString(env, args[1], "style", &style);
  cornerRadius = std::max(0.0, cornerRadius);
  tintAlpha = std::min(1.0, std::max(0.0, tintAlpha));

  ensureRegionRegistry();
  NSNumber* key = @(regionId);
  if (gRegionContainers[key] == nil) return makeBoolean(env, false);
  NSString* tintString = tint.empty() ? @"" : [NSString stringWithUTF8String:tint.c_str()];
  NSString* styleString = style.empty() ? @"regular" : [NSString stringWithUTF8String:style.c_str()];
  runOnMain(^{
    applyEffectOptions(key, cornerRadius, tintString, tintAlpha, styleString);
  });
  return makeBoolean(env, true);
}

napi_value RemoveRegion(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value args[1];
  if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc < 1) {
    return fail(env, "removeRegion(id) expects a region id");
  }
  int32_t regionId = 0;
  if (napi_get_value_int32(env, args[0], &regionId) != napi_ok) {
    return fail(env, "invalid region id");
  }
  ensureRegionRegistry();
  NSNumber* key = @(regionId);
  if (gRegionContainers[key] == nil) return makeBoolean(env, false);
  runOnMain(^{
    removeRegionById(key);
  });
  return makeBoolean(env, true);
}

napi_value RemoveAllRegions(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value args[1];
  if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc < 1) {
    return fail(env, "removeAllRegions(window) expects a window handle");
  }
  NSWindow* window = windowFromHandle(env, args[0]);
  ensureRegionRegistry();
  int32_t removed = 0;
  if (window != nil) {
    NSValue* target = [NSValue valueWithPointer:(__bridge void*)window];
    NSMutableArray<NSNumber*>* matches = [NSMutableArray array];
    for (NSNumber* key in gRegionWindows) {
      NSValue* owner = gRegionWindows[key];
      if (owner.pointerValue == target.pointerValue) [matches addObject:key];
    }
    runOnMain(^{
      for (NSNumber* key in matches) {
        removeRegionById(key);
      }
    });
    removed = (int32_t)matches.count;
  }
  napi_value result = nullptr;
  napi_create_int32(env, removed, &result);
  return result;
}

napi_value OrderBelow(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value args[2];
  if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc < 2) {
    return fail(env, "orderBelow(parent, child) expects two window handles");
  }
  NSWindow* parent = windowFromHandle(env, args[0]);
  NSWindow* child = windowFromHandle(env, args[1]);
  if (parent == nil || child == nil) return fail(env, "invalid NSWindow handle");
  [parent addChildWindow:child ordered:NSWindowBelow];
  return makeBoolean(env, true);
}

napi_value Detach(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value args[2];
  if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc < 2) {
    return fail(env, "detach(parent, child) expects two window handles");
  }
  NSWindow* parent = windowFromHandle(env, args[0]);
  NSWindow* child = windowFromHandle(env, args[1]);
  if (parent == nil || child == nil) return fail(env, "invalid NSWindow handle");
  [parent removeChildWindow:child];
  return makeBoolean(env, true);
}

napi_value SetFrame(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value args[2];
  if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc < 2) {
    return fail(env, "setFrame(handle, rect) expects a handle and a rect");
  }
  NSWindow* window = windowFromHandle(env, args[0]);
  NSRect frame;
  if (window == nil) return fail(env, "invalid NSWindow handle");
  if (!readRect(env, args[1], &frame)) return fail(env, "invalid rect");

  // A plain setFrame: does not cancel a running animator animation; a
  // zero-duration animator setFrame replaces it at the requested frame.
  [NSAnimationContext runAnimationGroup:^(NSAnimationContext* context) {
    context.duration = 0;
    context.timingFunction = nil;
    [[window animator] setFrame:frame display:YES];
  }
      completionHandler:^{
      }];
  return makeBoolean(env, true);
}

napi_value AnimateFrame(napi_env env, napi_callback_info info) {
  size_t argc = 3;
  napi_value args[3];
  if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc < 3) {
    return fail(env, "animateFrame(handle, rect, durationMs)");
  }
  NSWindow* window = windowFromHandle(env, args[0]);
  NSRect frame;
  double durationMs = 0;
  if (window == nil) return fail(env, "invalid NSWindow handle");
  if (!readRect(env, args[1], &frame)) return fail(env, "invalid rect");
  if (napi_get_value_double(env, args[2], &durationMs) != napi_ok) {
    return fail(env, "invalid duration");
  }
  if (durationMs < 0) durationMs = 0;

  [NSAnimationContext runAnimationGroup:^(NSAnimationContext* context) {
    context.duration = durationMs / 1000.0;
    context.timingFunction =
        [CAMediaTimingFunction functionWithName:kCAMediaTimingFunctionEaseInEaseOut];
    [[window animator] setFrame:frame display:YES];
  }
      completionHandler:^{
      }];
  return makeBoolean(env, true);
}

napi_value IsSupported(napi_env env, napi_callback_info info) {
  return makeBoolean(env, true);
}


/* ------------------------------------------------------------------------- */
/* Native omnibox suggestion strip                                           */
/* ------------------------------------------------------------------------- */


NSMutableDictionary<NSNumber*, BMROmniboxStripView*>* gStrips;
int32_t gNextStripId = 1;

void ensureStripRegistry() {
  if (gStrips != nil) return;
  gStrips = [NSMutableDictionary dictionary];
}

void omniboxCallJs(napi_env env, napi_value jsCallback, void* context, void* data) {
  (void)context;
  if (env == nullptr || jsCallback == nullptr) return;
  int64_t index = (int64_t)(intptr_t)data - 1;
  napi_value argv[1] = {nullptr};
  napi_create_int64(env, index, &argv[0]);
  napi_value global = nullptr;
  napi_get_global(env, &global);
  napi_call_function(env, global, jsCallback, 1, argv, nullptr);
}

napi_value OmniboxCreate(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value args[2];
  if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc < 2) {
    return fail(env, "omniboxCreate(window, onSelect) expects two arguments");
  }
  NSWindow* window = windowFromHandle(env, args[0]);
  if (window == nil) return fail(env, "invalid NSWindow handle");
  napi_valuetype callbackType = napi_undefined;
  napi_typeof(env, args[1], &callbackType);
  if (callbackType != napi_function) return fail(env, "onSelect must be a function");

  napi_value resourceName = nullptr;
  napi_create_string_utf8(env, "BMROmniboxSelect", NAPI_AUTO_LENGTH, &resourceName);
  napi_threadsafe_function tsFunction = nullptr;
  if (napi_create_threadsafe_function(env, args[1], nullptr, resourceName, 0, 1, nullptr, nullptr,
                                      nullptr, omniboxCallJs, &tsFunction) != napi_ok) {
    return fail(env, "failed to create omnibox callback");
  }

  ensureStripRegistry();
  NSNumber* key = @(gNextStripId++);
  runOnMain(^{
    BMROmniboxStripView* view = [[BMROmniboxStripView alloc] initWithFrame:NSMakeRect(0, 0, 320, 44)];
    view.tsFunction = (void*)tsFunction;
    view.hostWindow = window;
    view.autoresizingMask = NSViewNotSizable;

    BMROmniboxPanel* panel = [[BMROmniboxPanel alloc]
        initWithContentRect:NSMakeRect(0, 0, 320, 44)
                  styleMask:NSWindowStyleMaskBorderless
                    backing:NSBackingStoreBuffered
                      defer:NO];
    panel.opaque = NO;
    // ARC owns the panel via view.panel; without this, close/teardown paths
    // (including AppKit detaching children of a dying host window) add an
    // extra release on top and over-free the window.
    panel.releasedWhenClosed = NO;
    panel.backgroundColor = [NSColor clearColor];
    panel.hasShadow = YES;
    panel.level = NSFloatingWindowLevel;
    panel.acceptsMouseMovedEvents = YES;
    panel.collectionBehavior =
        NSWindowCollectionBehaviorCanJoinAllSpaces | NSWindowCollectionBehaviorFullScreenAuxiliary;
    panel.contentView = view;
    view.panel = panel;
    // AppKit keeps a child window attached to its parent: it follows window
    // drags natively without any per-move synchronization.
    [window addChildWindow:panel ordered:NSWindowAbove];
    [panel orderOut:nil];
    gStrips[key] = view;
  });
  napi_value result = nullptr;
  napi_create_int32(env, key.intValue, &result);
  return result;
}

BMROmniboxStripView* stripForId(napi_env env, napi_value value) {
  int32_t stripId = 0;
  if (napi_get_value_int32(env, value, &stripId) != napi_ok) return nil;
  ensureStripRegistry();
  return gStrips[@(stripId)];
}

napi_value OmniboxSetFrame(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value args[2];
  if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc < 2) {
    return fail(env, "omniboxSetFrame(id, rect) expects two arguments");
  }
  BMROmniboxStripView* view = stripForId(env, args[0]);
  if (view == nil) return fail(env, "unknown omnibox strip");
  NSRect rect;
  if (!readContentRect(env, args[1], &rect)) return fail(env, "invalid strip rect");
  runOnMain(^{
    NSWindow* host = view.hostWindow;
    NSWindow* panel = view.panel;
    NSView* content = host.contentView;
    if (content == nil || panel == nil) return;
    NSRect cv = frameInContentView(content, rect);
    NSRect inWindow = [content convertRect:cv toView:nil];
    NSRect screen = [host convertRectToScreen:inWindow];
    view.frame = NSMakeRect(0, 0, screen.size.width, screen.size.height);
    if (NSEqualRects(panel.frame, screen)) return;
    if (!panel.isVisible) {
      view.frameAnimationUntil = 0;
      [panel setFrame:screen display:YES];
      return;
    }
    CFTimeInterval now = CACurrentMediaTime();
    BOOL animating = now < view.frameAnimationUntil;
    BOOL burst = (now - view.lastFrameChangeAt) < 0.12;
    view.lastFrameChangeAt = now;
    if (animating || burst) {
      view.frameAnimationUntil = 0;
      [panel setFrame:screen display:YES];
      return;
    }
    view.frameAnimationUntil = now + 0.16;
    [NSAnimationContext runAnimationGroup:^(NSAnimationContext* context) {
      context.duration = 0.16;
      context.timingFunction =
          [CAMediaTimingFunction functionWithName:kCAMediaTimingFunctionEaseInEaseOut];
      [[panel animator] setFrame:screen display:YES];
    }
        completionHandler:^{
        }];
  });
  return makeBoolean(env, true);
}

napi_value OmniboxSetRows(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value args[2];
  if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc < 2) {
    return fail(env, "omniboxSetRows(id, rows) expects two arguments");
  }
  BMROmniboxStripView* view = stripForId(env, args[0]);
  if (view == nil) return fail(env, "unknown omnibox strip");
  bool isArray = false;
  if (napi_is_array(env, args[1], &isArray) != napi_ok || !isArray) {
    return fail(env, "rows must be an array");
  }
  uint32_t count = 0;
  napi_get_array_length(env, args[1], &count);
  NSMutableArray<BMROmniboxRow*>* rows = [NSMutableArray arrayWithCapacity:count];
  for (uint32_t i = 0; i < count; i++) {
    napi_value element = nullptr;
    if (napi_get_element(env, args[1], i, &element) != napi_ok) continue;
    BMROmniboxRow* row = [[BMROmniboxRow alloc] init];
    std::string title;
    std::string subtitle;
    std::string kind;
    readOptionalString(env, element, "title", &title);
    readOptionalString(env, element, "subtitle", &subtitle);
    readOptionalString(env, element, "kind", &kind);
    row.title = [NSString stringWithUTF8String:title.c_str()] ?: @"";
    row.subtitle = subtitle.empty() ? @"" : [NSString stringWithUTF8String:subtitle.c_str()];
    row.kind = kind.empty() ? @"" : [NSString stringWithUTF8String:kind.c_str()];
    [rows addObject:row];
  }
  runOnMain(^{
    view.rows = rows;
    if (view.hoverIndex >= (NSInteger)rows.count) view.hoverIndex = -1;
    if (view.pressedIndex >= (NSInteger)rows.count) view.pressedIndex = -1;
    [view setNeedsDisplay:YES];
  });
  return makeBoolean(env, true);
}

napi_value OmniboxSetSelected(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value args[2];
  if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc < 2) {
    return fail(env, "omniboxSetSelected(id, index) expects two arguments");
  }
  BMROmniboxStripView* view = stripForId(env, args[0]);
  if (view == nil) return fail(env, "unknown omnibox strip");
  int32_t index = -1;
  napi_get_value_int32(env, args[1], &index);
  runOnMain(^{
    view.selectedIndex = index;
    [view setNeedsDisplay:YES];
  });
  return makeBoolean(env, true);
}

napi_value OmniboxShow(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value args[1];
  if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc < 1) {
    return fail(env, "omniboxShow(id) expects one argument");
  }
  BMROmniboxStripView* view = stripForId(env, args[0]);
  if (view == nil) return fail(env, "unknown omnibox strip");
  runOnMain(^{
    view.pressedIndex = -1;
    view.fadeToken += 1;
    NSWindow* host = view.hostWindow;
    NSWindow* panel = view.panel;
    if (host == nil || panel == nil) return;
    if (panel.parentWindow != host) [host addChildWindow:panel ordered:NSWindowAbove];
    panel.alphaValue = 1.0;
    view.layer.opacity = 0.0f;
    [panel orderFront:nil];
    CABasicAnimation* fadeIn = [CABasicAnimation animationWithKeyPath:@"opacity"];
    fadeIn.fromValue = @0.0;
    fadeIn.toValue = @1.0;
    fadeIn.duration = 0.12;
    fadeIn.timingFunction =
        [CAMediaTimingFunction functionWithName:kCAMediaTimingFunctionEaseOut];
    view.layer.opacity = 1.0f;
    [view.layer addAnimation:fadeIn forKey:@"fade"];
    [view setNeedsDisplay:YES];
  });
  return makeBoolean(env, true);
}

napi_value OmniboxHide(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value args[1];
  if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc < 1) {
    return fail(env, "omniboxHide(id) expects one argument");
  }
  BMROmniboxStripView* view = stripForId(env, args[0]);
  if (view == nil) return fail(env, "unknown omnibox strip");
  runOnMain(^{
    view.pressedIndex = -1;
    view.fadeToken += 1;
    NSUInteger token = view.fadeToken;
    NSWindow* panel = view.panel;
    if (panel == nil || !panel.isVisible) return;
    CABasicAnimation* fadeOut = [CABasicAnimation animationWithKeyPath:@"opacity"];
    fadeOut.fromValue = @(view.layer.opacity);
    fadeOut.toValue = @0.0;
    fadeOut.duration = 0.10;
    fadeOut.timingFunction =
        [CAMediaTimingFunction functionWithName:kCAMediaTimingFunctionEaseIn];
    fadeOut.fillMode = kCAFillModeForwards;
    fadeOut.removedOnCompletion = YES;
    [CATransaction begin];
    [CATransaction setCompletionBlock:^{
      if (view.fadeToken != token) return;
      view.layer.opacity = 1.0f;
      [panel orderOut:nil];
    }];
    view.layer.opacity = 0.0f;
    [view.layer addAnimation:fadeOut forKey:@"fade"];
    [CATransaction commit];
  });
  return makeBoolean(env, true);
}

napi_value OmniboxDestroy(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value args[1];
  if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc < 1) {
    return fail(env, "omniboxDestroy(id) expects one argument");
  }
  int32_t stripId = 0;
  if (napi_get_value_int32(env, args[0], &stripId) != napi_ok) {
    return fail(env, "invalid strip id");
  }
  ensureStripRegistry();
  NSNumber* key = @(stripId);
  BMROmniboxStripView* view = gStrips[key];
  if (view != nil) {
    if (view.tsFunction != nullptr) {
      napi_release_threadsafe_function((napi_threadsafe_function)view.tsFunction, napi_tsfn_abort);
      view.tsFunction = nullptr;
    }
    runOnMain(^{
      NSWindow* host = view.hostWindow;
      NSWindow* panel = view.panel;
      if (host != nil && panel != nil) [host removeChildWindow:panel];
      // No [panel close]: releasedWhenClosed semantics would stack a release
      // on top of ARC's. orderOut + dropping the strong reference lets ARC
      // deallocate exactly once.
      [panel orderOut:nil];
      view.panel = nil;
      [view removeFromSuperview];
    });
    [gStrips removeObjectForKey:key];
  }
  return makeBoolean(env, true);
}

#define EXPORT(name, fn)                                                   \
  do {                                                                     \
    napi_value jsFn = nullptr;                                             \
    napi_create_function(env, name, NAPI_AUTO_LENGTH, fn, nullptr, &jsFn); \
    napi_set_named_property(env, exports, name, jsFn);                     \
  } while (0)

napi_value Init(napi_env env, napi_value exports) {
  EXPORT("orderBelow", OrderBelow);
  EXPORT("detach", Detach);
  EXPORT("animateFrame", AnimateFrame);
  EXPORT("setFrame", SetFrame);
  EXPORT("isSupported", IsSupported);
  EXPORT("isGlassSupported", IsGlassSupported);
  EXPORT("isReduceTransparencyEnabled", IsReduceTransparencyEnabled);
  EXPORT("addRegion", AddRegion);
  EXPORT("setRegionFrame", SetRegionFrame);
  EXPORT("setRegionOptions", SetRegionOptions);
  EXPORT("removeRegion", RemoveRegion);
  EXPORT("removeAllRegions", RemoveAllRegions);
  EXPORT("omniboxCreate", OmniboxCreate);
  EXPORT("omniboxSetFrame", OmniboxSetFrame);
  EXPORT("omniboxSetRows", OmniboxSetRows);
  EXPORT("omniboxSetSelected", OmniboxSetSelected);
  EXPORT("omniboxShow", OmniboxShow);
  EXPORT("omniboxHide", OmniboxHide);
  EXPORT("omniboxDestroy", OmniboxDestroy);
  return exports;
}

}  // namespace

NAPI_MODULE(NODE_GYP_MODULE_NAME, Init)
